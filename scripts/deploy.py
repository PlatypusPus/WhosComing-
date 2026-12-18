"""Deploy everything: python scripts/deploy.py --yes

Without --yes it only prints what it would do.
"""

import json
import sys
import time
import urllib.request

from aws import ARTIFACTS_STACK, MAIN_STACK, TAG, Aws, option_parser
from build_backend import build_backend, zip_folder
from tasks import BUILD, FRONTEND, ROOT, build_website, test, validate


def deploy_stack(aws, name, template, *extra):
    aws("cloudformation", "deploy", "--stack-name", name, "--template-file", template,
        "--tags", TAG, "--no-fail-on-empty-changeset", *extra)  # fmt: skip


def deploy_website(aws, app_id):
    """Amplify manual deployment: ask for an upload address, upload a zip, start, wait."""
    archive = BUILD / "website.zip"
    zip_folder(FRONTEND / "dist", archive)
    branch = ["--app-id", app_id, "--branch-name", "main"]

    # capture: the reply holds a temporary upload address that should not be in a log
    job = aws("amplify", "create-deployment", *branch, capture=True)
    request = urllib.request.Request(
        job["zipUploadUrl"],
        data=archive.read_bytes(),
        method="PUT",
        headers={"Content-Type": "application/zip"},
    )
    urllib.request.urlopen(request, timeout=120).close()
    aws("amplify", "start-deployment", *branch, "--job-id", job["jobId"], capture=True)

    for _ in range(60):
        reply = aws("amplify", "get-job", *branch, "--job-id", job["jobId"], capture=True)
        status = reply["job"]["summary"]["status"]
        if status == "SUCCEED":
            return
        if status in ("FAILED", "CANCELLED"):
            break
        time.sleep(5)
    sys.exit(f"Stopped: the website deployment ended as {status}.")


def main():
    parser = option_parser(__doc__)
    parser.add_argument("--notes", choices=["fake", "bedrock"], default="fake",
                        help="how food notes are read (default: fake, no AI)")  # fmt: skip
    parser.add_argument("--menus", choices=["off", "fake", "gemini"],
                        help="how menu links are read: off, fake, or gemini with the key in Parameter Store. Remembered by later deployments")  # fmt: skip
    parser.add_argument("--domain", help="own website address. Remembered by later deployments")
    options = parser.parse_args()
    print(f"""This will use profile {options.profile} in {options.region} to:
  1. run all tests and check the templates, and stop if anything fails
  2. build the backend package
  3. create or update stack {ARTIFACTS_STACK}: one private bucket for packages
  4. create or update stack {MAIN_STACK}: API, function, table, logs, website app
     (food notes: {options.notes})
  5. build the website with the API address and upload it to Amplify
  6. check that the API answers
The resources are listed in infra/README.md.""")
    if not options.yes:
        sys.exit("Nothing was done. Add --yes to go ahead.")

    aws = Aws(options)
    test()
    validate()
    build_backend()

    deploy_stack(aws, ARTIFACTS_STACK, ROOT / "infra/artifacts.yaml")
    bucket = aws.outputs(ARTIFACTS_STACK)["BucketName"]
    packaged = BUILD / "packaged.yaml"
    aws("cloudformation", "package", "--template-file", ROOT / "infra/template.yaml",
        "--s3-bucket", bucket, "--output-template-file", packaged)  # fmt: skip
    deploy_stack(aws, MAIN_STACK, packaged, "--capabilities", "CAPABILITY_IAM",
                 "--parameter-overrides", f"NotesMode={options.notes}",
                 *([f"DomainName={options.domain}"] if options.domain else []),
                 *([f"MenusMode={options.menus}"] if options.menus else []))  # fmt: skip

    outputs = aws.outputs(MAIN_STACK)
    build_website(outputs["ApiUrl"])
    deploy_website(aws, outputs["AmplifyAppId"])

    with urllib.request.urlopen(outputs["ApiUrl"] + "/health", timeout=30) as reply:
        print("API health:", json.load(reply))
    print("Website:", outputs["WebsiteUrl"])


if __name__ == "__main__":
    main()
