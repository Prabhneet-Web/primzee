#!/bin/sh
# The server's own parts of this folder: timers, the metadata block and the disk/memory agent.
# Every release runs it after syncing the folder, so it must stay safe to repeat.
set -eu
cd /opt/primzee
chmod 755 ./*.sh
install -m 644 primzee-backup.service primzee-backup.timer primzee-imds-block.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable primzee-imds-block.service primzee-backup.timer
systemctl restart primzee-imds-block.service
systemctl start primzee-backup.timer
/opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl -a fetch-config -m ec2 -s \
	-c file:/opt/primzee/cloudwatch-agent.json >/dev/null
