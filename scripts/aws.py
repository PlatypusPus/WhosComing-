"""The AWS command line, used by deploy.py and destroy.py."""

import argparse
import json
import os

from tasks import REGION, run

MAIN_STACK = "whoscoming"
ARTIFACTS_STACK = "whoscoming-artifacts"
TAG = "Project=whoscoming"


class Aws:
    def __init__(self, options):
        # Set AWS_CLI to the full path if the aws command is not on PATH.
        self.program = os.environ.get("AWS_CLI", "aws")
        self.options = options

    def __call__(self, *command, capture=False):
        """Run one command. With capture, return the reply instead of printing it."""
        reply = run(
            self.program, *command,
            "--profile", self.options.profile, "--region", self.options.region,
            "--output", "json", "--no-cli-pager",
            capture=capture,
        )  # fmt: skip
        return json.loads(reply) if capture and reply.strip() else None

    def stacks(self):
        return self("cloudformation", "describe-stacks", capture=True)["Stacks"]

    def outputs(self, name):
        stack = next(s for s in self.stacks() if s["StackName"] == name)
        return {o["OutputKey"]: o["OutputValue"] for o in stack.get("Outputs", [])}

    def is_ours(self, name):
        """True if the stack exists and has the tag that deploy.py gives it."""
        key, value = TAG.split("=")
        return any(
            s["StackName"] == name and {"Key": key, "Value": value} in s["Tags"]
            for s in self.stacks()
        )


def option_parser(description):
    parser = argparse.ArgumentParser(description=description)
    parser.add_argument("--yes", action="store_true", help="really do it")
    parser.add_argument("--profile", default="whoscoming")
    parser.add_argument("--region", default=REGION)
    return parser
