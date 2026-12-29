# Hosting

Grotti is one container. It serves the web app and the API on port 3000 and saves everything in `/data`.

## Start

On the machine that runs Docker, in a folder for Grotti:

```sh
curl -fO https://raw.githubusercontent.com/fiddur/grotti/main/docker-compose.yml
docker compose up -d --wait
docker compose logs grotti | grep "Setup code"
```

Open the server in a browser, at the address it will keep, and make the first account with the setup code. That
account runs the server. The code is the same each time the server starts, and it is only logged and accepted
until there is an account. Make the account soon after the server can be reached from the internet.

`curl http://localhost:3000/api/health` answers `{"ok":true,"build":"<commit>"}` when the server works, and
Docker checks the same address by itself.

Settings that Docker needs go in a file named `.env` beside `docker-compose.yml`. None are required, and
[.env.example](../.env.example) lists them all. Everything else is set in the browser.

## HTTPS with Apache on another machine

Passkeys and offline use only work over HTTPS, so put a reverse proxy with a certificate in front.
[apache.conf](apache.conf) is a complete site for Apache 2.4. Get the certificate first, since Apache does not
start with a site whose certificate is missing. Then, on the Apache machine:

```sh
curl -fO https://raw.githubusercontent.com/fiddur/grotti/main/docs/apache.conf
nano apache.conf   # change the host name, the certificate and the address of the Docker machine
sudo cp apache.conf /etc/apache2/sites-available/grotti.conf
sudo a2enmod ssl proxy proxy_http headers http2
sudo a2ensite grotti
sudo apachectl configtest && sudo systemctl restart apache2
```

If `configtest` finds an error, correct it or run `sudo a2dissite grotti`, so that Apache can start again.

- **One host name of its own.** Grotti has to be at the root of its address, not in a folder under another site.
- **Decide the address before the first account.** Passkeys are tied to it.
- **Pass everything on**, also `/api/events`, `/mcp`, `/oauth/` and `/.well-known/`. A certificate tool that
  answers `/.well-known/acme-challenge/` itself is fine.
- **HTTP/2 matters.** Each open tab keeps a connection for live updates, and browsers open only about six to a
  site without it. Apache offers it with `mpm_event`, its default, but not with `mpm_prefork`, which mod_php uses.
- **Another proxy than Apache** must not buffer answers, or live updates arrive late. In nginx it is
  `proxy_buffering off`. It also has to pass on the host name that the visitor asked for, as `Host` or
  `X-Forwarded-Host`, or changes from some browsers are refused.

### The way between the machines

The traffic between Apache and Grotti is not encrypted, so keep it on a network you trust.

Grotti listens on all addresses of the Docker machine unless `.env` says otherwise. Set its address on the local
network, such as `GROTTI_LISTEN=192.168.1.20:3000`. If Apache runs on the same machine, use
`GROTTI_LISTEN=127.0.0.1:3000`.

Docker opens the port past ufw. To let only the Apache machine in, set `GROTTI_LISTEN` to an IPv4 address as
above, since this rule does not cover IPv6. Here Apache is 192.168.1.10 and the network card is `eth0`:

```sh
sudo iptables -I DOCKER-USER -i eth0 -p tcp -m conntrack --ctorigdstport 3000 --ctdir ORIGINAL ! -s 192.168.1.10 -j DROP
```

The rule is gone after a restart of the machine unless you save it, for example with `iptables-persistent`.
[Docker's guide](https://docs.docker.com/engine/network/firewall-iptables/) explains more.

## Signing in

There are no passwords. People sign in with a passkey, with Google or with a sign-in service of your own that
speaks OpenID Connect. Passkeys always work. The other two are turned on in the browser, under Server and
Settings. Server is in the menu, and on a narrow screen such as a phone it is a button on your account page. Register
Grotti at the service as a web application with this redirect address, which the settings page also shows:

| Service  | Redirect address                                      |
| -------- | ----------------------------------------------------- |
| Google   | `https://grotti.example.org/api/auth/google/callback` |
| Your own | `https://grotti.example.org/api/auth/oidc/callback`   |

Google also asks for two addresses when you set up its consent screen. Anyone can read both pages, in Swedish or
English:

| Google asks for       | Address                              |
| --------------------- | ------------------------------------ |
| Privacy policy link   | `https://grotti.example.org/privacy` |
| Terms of service link | `https://grotti.example.org/terms`   |

First write who runs the server and an email for questions under Server and Settings, since the pages say so. They tell
what Grotti itself saves and sends. If you do more with the data, such as keeping the log of your proxy, tell people
that yourself.

Nobody gets an account by signing in with a service. They need an invitation, unless the settings let anyone join.

### Someone is locked out

The superadmin can make a link that lets someone in once: under Server and Users, choose the person. If it is the
superadmin who is locked out, get a new setup code on the machine that runs Docker:

```sh
docker compose exec grotti node apps/backend/src/cli/setup-code.ts
```

Write it at `https://grotti.example.org/setup` within an hour. If there are several superadmins, add the name of
the one it is for to the end of the command.

### A new address

The server's address is the one where you made the first account, until you move it. Passkeys only work there. To move
it, let the new address lead to the server over HTTPS, get a new setup code with the command above, and use it at
`/setup` on the new address. Then add a new passkey. Everyone else needs a link that lets them in once, which you make
under Users, or signs in with Google or your own service. There, first add the new redirect address. Phones and other
apps have to be connected again. In the Android app, that is under "Use another server". If you move back, the old
passkeys work again.

## Language

Grotti speaks English and Swedish. Everyone can choose a language on their account page, and it goes for the web and the
Android app. For those who have not, you can choose a default language under Server and Settings. It is also what people
meet on the sign-in page, where they can change it. Without a default, Grotti speaks the language of the browser or the
phone. If yours is missing, you can [add it](TRANSLATING.md).

## Email

Grotti only sends invitations by email, and only if you give it a mail server under Server and Settings. Without
it, invitations are links and QR codes.

## Byggvir

Each user connects their own [Byggvir](https://github.com/fiddur/byggvir) on their account page, and any Byggvir on the
internet with `https` works. Under Server and Settings you can turn that off, or let users connect only the ones you list.

A Byggvir on your own network, or without `https`, has to be on that list. Grotti's container has to reach it at the same
address as the browsers do, so `http://localhost:3001` does not work from inside Docker. Grotti
trusts what is on the list, so only add servers that are yours.

## ICA

Under Server and Settings you can let users link their lists to their lists in ICA's app. It is off to begin with, and only
works from a server in Sweden, since ICA refuses all others. Grotti's container has to reach `ims.icagruppen.se` and
`apimgw-pub.ica.se`. [Lists that follow ICA](ICA.md) tells what is sent and saved. It is not official, so it
can stop working. Turning it off stops all sending and fetching, and the links wait until it is turned on again.

## The Android app

From 0.2.0 on, each release carries the app that fits it, and `/app` on your server is the page to download it from.
There is nothing to set up, and from 0.3.0 on, the app that people download from your server already knows its address.
Phones reach the server at the same address as browsers, so it needs a certificate that phones trust, such as one from Let's
Encrypt. A certificate from an authority of your own does not work.

The image `develop` carries a test version, Grotti develop, which can be installed beside the real one.

## Update

```sh
docker compose pull
docker compose up -d --wait
```

The database is brought up to date when the server starts. Images are published as:

| Tag                     | What it is                                                     |
| ----------------------- | -------------------------------------------------------------- |
| `main`                  | The latest release                                             |
| A version, like `0.1.0` | One release, for staying on it or going back                   |
| `develop`               | The latest that is built, not yet a release                    |
| `sha-<commit>`          | One build, by the whole commit hash that `/api/health` answers |

A release has a version like `0.1.0`. In `develop` the last number is the number of the build, like `0.1.57`, which is
run 57 under Actions on GitHub. When you are signed in, the version is at the bottom of each page.

Choose one with `GROTTI_TAG` in `.env`. Going back to an older image does not undo changes to the database, so
take a backup first.

To go from `develop` to the releases, wait for a release that is newer than the image you run. Then remove `GROTTI_TAG`
from `.env` and update as above. An older one may not understand what `develop` has done to the database. Compare when
they were [published](https://github.com/fiddur/grotti/pkgs/container/grotti) and not their numbers, since the release
`0.2.0` is newer than the build `0.2.57` that led up to it. Phones with the test version of the app then need the real one
from `/app`. Remove the test version when it has sent what was waiting in it. If a browser says "Could not load the page"
after the change, close or reload the tabs with Grotti that were open before it. Nothing is lost.

## Backup

Everything is in the volume `grotti_data`. Stop the server while you copy it:

```sh
docker compose stop
docker run --rm -v grotti_data:/data:ro -v "$PWD":/backup alpine \
  sh -c "umask 077 && tar czf /backup/grotti-backup.tar.gz -C /data ."
docker compose start
```

To restore into an empty volume, before the first start on a new machine:

```sh
docker compose create
docker run --rm -v grotti_data:/data -v "$PWD":/backup alpine tar xzf /backup/grotti-backup.tar.gz -C /data
docker compose start
```

The backup belongs to root and only root can read it. It holds everything people have written, and also
`grotti.key`, which opens the saved client secrets and the mail password. Keep it private.

## A folder instead of a volume

Change `data:/data` in `docker-compose.yml` to a folder such as `./data:/data`. Make the folder first, for the
user that Grotti runs as: `sudo install -d -m 700 -o 1000 -g 1000 data`.
