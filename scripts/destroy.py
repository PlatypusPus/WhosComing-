"""Remove this project from AWS: python scripts/destroy.py --yes

Without --yes it only prints what it would do.
"""

import sys

from aws import ARTIFACTS_STACK, MAIN_STACK, Aws, option_parser


def main():
    options = option_parser(__doc__).parse_args()
    print(f"""This will use profile {options.profile} in {options.region} to delete for good:
  1. stack {MAIN_STACK}: API, function, website, logs, and the table with every event
  2. stack {ARTIFACTS_STACK}: the package bucket and its files
Nothing else is touched.""")
    if not options.yes:
        sys.exit("Nothing was done. Add --yes to go ahead.")

    aws = Aws(options)
    for name in (MAIN_STACK, ARTIFACTS_STACK):
        if not aws.is_ours(name):
            print(f"Skipped {name}: no such stack with this project's tag.")
            continue
        if name == ARTIFACTS_STACK:  # a bucket must be empty before it can be deleted
            bucket = aws.outputs(name).get("BucketName")
            if bucket:
                aws("s3", "rm", f"s3://{bucket}", "--recursive")
        aws("cloudformation", "delete-stack", "--stack-name", name)
        aws("cloudformation", "wait", "stack-delete-complete", "--stack-name", name)
        print(f"Deleted {name}.")


if __name__ == "__main__":
    main()
