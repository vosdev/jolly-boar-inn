# Self host instructions

## Requirements

- Linux system with at least 3 GiB of memory
- Docker
- `make`
- `git`
- A reverse proxy
- Knowledge about how to selfhost software.

## README

This repository only includes the game itself. It needs local preparation before it is playable.

Assets like NPC/Pet chatheads, sounds and other art is downloaded through `make fetch-assets`.

This can take over 15 minutes to complete. The `fetch-assets` script adheres to the OSRS Wiki guidelines for automated script usage, which is:

- 1 api call per second
- A mandatory User Agent describing what you are using the api for + a way to contact you

The world map is rendered from the game cache by `make gen-map`, which downloads 210 MB from [OpenRS2](https://archive.openrs2.org) and takes about 2 minutes.

Besides assets, some questions are dynamically generated based on Grand Exchange prices. They will have to be refreshed every so often.

## Instructions

1. Make sure you have all the requirements present.

2. Clone the git repository && cd, then `git checkout stable`: the latest release and its updates

3. `cp .env.example .env`

4. Modify `.env` accordingly to your personal setup. At minimum:
    - `PUBLIC_BASE_URL`
    - `POSTGRES_PASSWORD`
    - `WIKI_USER_AGENT`
    - `FORWARDED_ALLOW_IPS` if you use a reverse proxy

5. `make all`: fetches the assets, renders the map, generates the price questions and builds the images

6. `make deploy` to launch the server

7. Set up a reverse proxy for port 8000. Give it an idle timeout (a few minutes) for client
   connections: the app never closes one that opens and sends nothing, and each counts against
   its connection limit.

## Update instructions

1. `make upgrade` to check out the latest release and its updates. Most updates keep the version:
   What's new shows the build's date, and `monitoring/alerts.yml` can alert when it is over 14 days old.
2. `make all` to make sure all assets are up to date.
3. `make deploy`

## Backups

Suggestions, reports, question edits and statistics live only in the `pgdata` volume. Back it up
before every update, since a database never goes back to an older version. People can keep playing:

```
docker compose exec -T postgres pg_dump -U jbi jbi | gzip > jbi-$(date +%F).sql.gz
```

To restore, start Postgres alone on an empty volume, since the app fills an empty database itself.
**`down -v` deletes the current data.**

```
docker compose down -v
docker compose up -d --wait postgres
gunzip -c jbi-2026-12-24.sql.gz | docker compose exec -T postgres psql -U jbi -q -v ON_ERROR_STOP=1 jbi
make deploy
```

Keep a copy of `.env` too. With your own `POSTGRES_USER` or `POSTGRES_DB`, use those names.

## Branding

Four variables in `.env` give your instance its own name, logo, host and default theme:
`PUBLIC_SITE_NAME`, `PUBLIC_SITE_LOGO`, `PUBLIC_HERO_NAME` and `PUBLIC_DEFAULT_THEME`, described in
[`.env.example`](.env.example). They are baked into the client, so run `make build`
after changing them.


## Profiling

Set `PYROSCOPE_SERVER_ADDRESS` in `.env` to send CPU profiles to Pyroscope or Grafana Cloud
Profiles, so a lag spike traces to the code behind it. Unset, nothing runs. Basic auth and a
tenant id are optional, see [`.env.example`](.env.example). Profiles carry the app version only,
no room, name or address.

## Client errors and Web Vitals

Set `FARO_URL` in `.env` to send players' browser errors and Web Vitals to a Grafana Faro
receiver, such as Alloy's `faro.receiver` forwarding to Loki. Unset, browsers never load the SDK.
A restart is enough, no rebuild. Reports carry no tokens, stored data or room codes.

The simplest setup is a path, `FARO_URL=/faro/collect`, with your reverse proxy sending
`/faro/collect` to the receiver's `/collect`. An absolute URL works too: the app adds its origin to
the CSP, and the receiver's `cors_allowed_origins` must list your site. Sessions end when the tab
closes; how long Loki keeps them is its retention setting.
The starter dashboard's Faro row reads Loki streams labelled `service_name="jolly-boar-inn"`;
set it with the receiver's `extra_log_labels`.
