# Putting Zelo on a public website

One Linux server with Docker is enough: 2 processors, 4 GB of memory, 30 GB of disk. Five services run on it, plus a short job that updates the database at each start. Only the proxy, Caddy, is reachable from outside. It gets and renews the certificate by itself.

The code repository does not have to be public for the site to be.

## Before you start

- A domain whose DNS record points at the server.
- Ports 80 and 443 open. Keep every other port closed, apart from your own way in.
- An OpenAI key, if you want translation and the assistant. Set a monthly limit on the OpenAI side too: `AI_DAILY_BUDGET_USD` stops this site's own spending, but it cannot protect a key that leaks.

**Mainland China and Hong Kong.** OpenAI does not list them as supported places, and its terms may also cover the people who use your site from there. Ask OpenAI or a lawyer before you invite users there, or use another provider: `AI_BASE_URL` accepts any service that speaks the same protocol, with the model names set to match. Public websites hosted in mainland China also need an ICP filing.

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

Open the domain. The marketplace is empty until suppliers join. To show the demo companies and products, all marked as demo:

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

The administrator checks suppliers' licence numbers, blocks products and reads reports, and has no way into private conversations. When someone in a conversation reports a message, the administrator sees that one message.

## Later

Update to a new version with `git pull`, then the same `up` command. Database changes apply by themselves before the new version starts.

Back up two things, the database and the uploads. Keep the copies on another machine:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production exec -T postgres pg_dump -U zelo -Fc zelo > zelo.dump
```
```bash
docker compose -f docker-compose.prod.yml --env-file .env.production cp api:/data ./uploads-backup
```

To restore on a new server, start the site once, then stop the two apps, load both copies, give the uploads back to the app's own user and start again:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production stop api web
```
```bash
docker compose -f docker-compose.prod.yml --env-file .env.production exec -T postgres pg_restore -U zelo -d zelo --clean --if-exists < zelo.dump
```
```bash
docker compose -f docker-compose.prod.yml --env-file .env.production cp ./uploads-backup/. api:/data
```
```bash
docker compose -f docker-compose.prod.yml --env-file .env.production run --rm --no-deps --user root --cap-add CHOWN --cap-add DAC_OVERRIDE --entrypoint chown api -R node:node /data
```
```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --wait
```

Read the logs with `docker compose -f docker-compose.prod.yml --env-file .env.production logs -f api`.

## If you use another proxy

It must do three things, or limits and live chat break:

1. Send `/api/*` and `/socket.io/*` to the API and everything else to the web app, with WebSocket support.
2. **Replace** `X-Forwarded-For` with the visitor's address, not add to it. Otherwise anyone can pretend to be someone else and avoid the sign-in limits.
3. Have its address in `TRUST_PROXY`. If you put a service such as Cloudflare in front of Caddy, configure Caddy to trust it first, or all visitors look like one.

## Before real customers

Payments are simulated. Before you take real orders you need a payment provider, email for confirmation and password reset, virus scanning for uploads, and the terms and privacy pages checked by a lawyer.
