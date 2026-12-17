#!/bin/sh
# Runs shell lines on the PRIMZEE server through SSM Run Command, waits, prints their output, fails if they fail.
# Used by the GitHub release jobs:  deploy/ssm-run.sh <instance-id> '<line>' ['<line>' ...]
set -eu
id=$1
shift
cmd=$(aws ssm send-command --instance-ids "$id" --document-name AWS-RunShellScript \
	--parameters "$(jq -cn --args '{commands: (["set -e"] + $ARGS.positional), executionTimeout: ["900"]}' "$@")" \
	--query Command.CommandId --output text)
while :; do
	sleep 5
	status=$(aws ssm get-command-invocation --command-id "$cmd" --instance-id "$id" --query Status --output text 2>/dev/null) || status=Pending
	case $status in Pending | InProgress | Delayed) ;; *) break ;; esac
done
aws ssm get-command-invocation --command-id "$cmd" --instance-id "$id" \
	--query '[StandardOutputContent, StandardErrorContent]' --output text
echo "server: $status"
[ "$status" = Success ]
