# Security policy

Report a vulnerability privately through
[GitHub's advisory form](https://github.com/vosdev/jolly-boar-inn/security/advisories/new), not in a
public issue. Include what you did, what happened and the build line at the top of What's new.

Only the latest release is supported. Its fixes ship from the `stable` branch, often without a new version, and are
not backported to older versions, so self-hosted instances should stay up to date (`make upgrade`).

A flaw in this code is in scope wherever the inn is hosted. A problem with one selfhosted instance's
setup (its domain, proxy or `ADMIN_TOKEN`) goes to whoever runs it.
