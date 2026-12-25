# Putting Zelo on a public website

One Linux server with Docker is enough: 2 processors, 4 GB of memory, 30 GB of disk. Five services run on it, plus a short job that updates the database at each start. Only the proxy, Caddy, is reachable from outside. It gets and renews the certificate by itself.

The code repository does not have to be public for the site to be.

## Before you start

- A domain with an A record that points at the server's IPv4 address. Do not add an AAAA record; the reason is under "IPv6".
- Ports 80 and 443 open. Keep every other port closed, apart from your own way in.
- An OpenAI key, if you want translation and the assistant. Set a monthly limit on the OpenAI side too: `AI_DAILY_BUDGET_USD` stops this site's own spending, but it cannot protect a key that leaks. One company can use 10% of the day's budget (`AI_COMPANY_SHARE_PERCENT`), and the last 30% is kept for translating chat messages (`AI_TRANSLATION_RESERVE_PERCENT`). Pictures are drawn from the chat without anybody asking and are what uses the budget up fastest: with these settings a company gets about six a day. The company whose message set it off pays, never the other side. Raise the budget or the share for more, or set `AI_AUTO_PICTURES=false`.

**Mainland China and Hong Kong.** OpenAI does not list them as supported places, and its terms may also cover the people who use your site from there. Ask OpenAI or a lawyer before you invite users there, or use another provider: set `AI_BASE_URL` in `.env.production` to a service that speaks the same protocol, and the four `AI_..._MODEL` and `AI_IMAGE_QUALITY` settings to match it. The privacy page and the help page name OpenAI, so change `apps/web/messages/en/info.json` and `apps/web/messages/zh/info.json` too, and build again. The daily budget is worked out with OpenAI's prices: set a limit on the other provider's side as well. Public websites hosted in mainland China also need an ICP filing.

## First start

```bash
git clone https://github.com/ZelinZhu-Richard/cross-board-e-commerce-1.0.git zelo
```
```bash
cd zelo
```
```bash
cp .env.production.example .env.production
```

Fill in `.env.production`, then:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build --wait
```

Open the domain. The product categories are there from the first start; there are no companies or products until suppliers join. To show the demo companies and products, all marked as demo:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production run --rm migrate pnpm --filter @zelo/api db:seed
```

`DEMO_LOGIN=true` lets every visitor share the demo buyer and supplier. Visitors then see each other's demo chats, and their use counts towards your AI budget. Leave it off unless you want that.

## The administrator

There is no default administrator. Create one; the first line asks for the email and a password without showing it or leaving it in the shell's history:

```bash
read -r -p "Email: " ADMIN_EMAIL && read -r -s -p "Password: " ADMIN_PASSWORD && export ADMIN_EMAIL ADMIN_PASSWORD
```
```bash
docker compose -f docker-compose.prod.yml --env-file .env.production run --rm -e ADMIN_EMAIL -e ADMIN_PASSWORD migrate pnpm --filter @zelo/api admin:create
```
```bash
unset ADMIN_PASSWORD
```

The administrator checks suppliers' licence numbers, blocks products, suspends companies and reads reports, and has no way into private conversations. When someone in a conversation reports a message, the administrator sees that one message.

Suspending a company hides its storefront and products and stops new orders, chats and agreements with it. Its existing orders and conversations stay open to both sides. Disabling a person's account is something else: it signs that person out and leaves the company selling.

## Later

Update to a new version with `git pull`, then the same `up` command. Database changes apply by themselves before the new version starts.

Back up two things, the database and the uploads. The copies hold every message, address and file, so they go into a folder only you can read, outside the code folder, where they can never be committed or built into an image:

```bash
(umask 077 && mkdir -p ~/zelo-backups/uploads)
```
```bash
(umask 077 && docker compose -f docker-compose.prod.yml --env-file .env.production exec -T postgres pg_dump -U zelo -Fc zelo > ~/zelo-backups/zelo.dump)
```
```bash
docker compose -f docker-compose.prod.yml --env-file .env.production cp api:/data/. ~/zelo-backups/uploads
```

Then copy `~/zelo-backups` to another machine. A backup on the same disk does not survive the disk.

To restore on a new server, start the site once, then stop the two apps, load both copies, give the uploads back to the app's own user and start again:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production stop api web
```
```bash
docker compose -f docker-compose.prod.yml --env-file .env.production exec -T postgres pg_restore -U zelo -d zelo --clean --if-exists < ~/zelo-backups/zelo.dump
```
```bash
docker compose -f docker-compose.prod.yml --env-file .env.production cp ~/zelo-backups/uploads/. api:/data
```
```bash
docker compose -f docker-compose.prod.yml --env-file .env.production run --rm --no-deps --user root --cap-add CHOWN --cap-add DAC_OVERRIDE --entrypoint chown api -R node:node /data
```
```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --wait
```

Read the logs with `docker compose -f docker-compose.prod.yml --env-file .env.production logs -f api`.

Logs are kept to 50 MB for each service.

## Disk and memory

Each company has 1 GB for files, and 200 MB in its first week. All uploads stop while the disk has less than 1 GB free, because the database is on the same disk: messages and orders then go on. Change the three `UPLOAD_...` settings for a smaller or larger server. Files uploaded to a chat and never sent are deleted after a day. AI design pictures do not count towards a company's space; the AI budget limits them.

The memory limits in `docker-compose.prod.yml` are for a server with 4 GB. A service that reaches its limit is restarted alone. On a larger server, raise `mem_limit` of `postgres` first.

## IPv6

The site listens on IPv4 only. Docker's network here has no IPv6, so it would pass every IPv6 visitor on under one address of its own. All of them would then share one sign-in limit, and one person guessing passwords could keep the others out. Visitors on IPv6-only mobile networks still reach an IPv4 site through their provider.

To serve IPv6, put a proxy that speaks it in front (next section), or give Docker's `edge` network IPv6 and remove `0.0.0.0:` from the ports. If you do the second, open the site from two IPv6 connections and check in Caddy's log that their addresses differ before you add the AAAA record. We have not tested it.

## If you use another proxy

It must do three things, or limits and live chat break:

1. Send `/api/*` and `/socket.io/*` to the API and everything else to the web app, with WebSocket support.
2. **Replace** `X-Forwarded-For` with the visitor's address, not add to it. Otherwise anyone can pretend to be someone else and avoid the sign-in limits.
3. Have its address in `TRUST_PROXY`. If you put a service such as Cloudflare in front of Caddy, configure Caddy to trust it first, or all visitors look like one.

## Before real customers

Payments are simulated. Before you take real orders you need a payment provider, email for confirmation and password reset, virus scanning for uploads, and the terms and privacy pages checked by a lawyer.
