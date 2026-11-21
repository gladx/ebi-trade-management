# راه‌اندازی روی سرور Ubuntu

این راهنما سیستم را روی Ubuntu 22.04 یا 24.04 بالا می‌آورد:

- برنامه یک **فایل اجرایی تکی** است (سرور، صفحه‌ها و ساخت PDF داخلش است). روی سرور نه Bun لازم است و نه Node.
- داده‌ها، از جمله رسیدها و عکس‌ها، در **یک فایل SQLite** نگه داشته می‌شوند.
- **nginx** جلوی برنامه می‌نشیند و HTTPS را با گواهی رایگان Let's Encrypt می‌دهد.
- **systemd** برنامه را همیشه روشن نگه می‌دارد.

در دستورها این مقادیر را با مقدار خودتان عوض کنید:

| مقدار نمونه       | یعنی                                |
| ----------------- | ----------------------------------- |
| `app.example.com` | دامنه‌ای که سیستم روی آن باز می‌شود |
| `SERVER_IP`       | آی‌پی سرور                          |
| `ubuntu`          | کاربر SSH شما روی سرور              |

---

## ۱. ساخت فایل اجرایی (روی سیستم خودتان)

در پوشهٔ پروژه:

```bash
bun install
```

```bash
bun run build:linux
```

خروجی `dist/trade-linux-x64` است (حدود ۱۲۰ مگابایت). اگر سرور ARM است (مثلاً Graviton یا Ampere):

```bash
bun scripts/build.ts --target=bun-linux-arm64 dist/trade-linux-arm64
```

> معماری سرور را با `uname -m` روی سرور ببینید: `x86_64` یعنی نسخهٔ x64 و `aarch64` یعنی arm64.

---

## ۲. آماده‌سازی سرور

```bash
ssh ubuntu@SERVER_IP
```

```bash
sudo apt update && sudo apt upgrade -y
```

```bash
sudo apt install -y nginx certbot python3-certbot-nginx sqlite3 ufw
```

یک کاربر سیستمی بدون ورود، فقط برای اجرای برنامه:

```bash
sudo useradd --system --home /var/lib/trade --shell /usr/sbin/nologin trade
```

پوشه‌ها: برنامه در `/opt/trade`، داده در `/var/lib/trade`، تنظیمات در `/etc/trade`، بکاپ در `/var/backups/trade`:

```bash
sudo mkdir -p /opt/trade /var/lib/trade /etc/trade /var/backups/trade
```

پوشهٔ برنامه باید برای کاربر `trade` باز باشد (روی سرورهایی که `umask` سخت‌گیرانه دارند خودبه‌خود نیست):

```bash
sudo chmod 755 /opt /opt/trade
```

```bash
sudo chown trade:trade /var/lib/trade /var/backups/trade
```

دیوار آتش: فقط SSH و وب باز باشد. برنامه روی پورت داخلی 3100 فقط به nginx جواب می‌دهد.

```bash
sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable
```

---

## ۳. انتقال فایل اجرایی

> فایل درست `dist/trade-linux-x64` است، نه `dist/trade`. فایل `dist/trade` (از `bun run build`) برای همان سیستمی است که رویش ساخته شده (مثلاً Mac) و روی سرور خطای `Exec format error` یا `status=203/EXEC` می‌دهد. پیش از فرستادن ببینید: `file dist/trade-linux-x64` باید بگوید `ELF 64-bit ... x86-64`.

روی سیستم خودتان:

```bash
scp dist/trade-linux-x64 ubuntu@SERVER_IP:/tmp/trade
```

روی سرور:

```bash
sudo install -o root -g root -m 755 /tmp/trade /opt/trade/trade && rm /tmp/trade
```

---

## ۴. تنظیمات

```bash
sudo nano /etc/trade/trade.env
```

این را بگذارید و مقدارها را عوض کنید:

```ini
NODE_ENV=production
# فقط روی خود سرور گوش بدهد؛ از بیرون فقط از راه nginx
HOST=127.0.0.1
PORT=3100
DATABASE_PATH=/var/lib/trade/trade.db
# نشانی عمومی، با https؛ برای کوکی امن و بررسی مبدأ درخواست‌ها لازم است
APP_ORIGIN=https://app.example.com
# برنامه پشت nginx است: آی‌پی واقعی کاربر را از nginx بگیرد (برای محدودیت تلاش ورود و لاگ)
TRUST_PROXY=1

# قفل دوم پیش از صفحهٔ ورود (HTTP Basic Auth). خالی بگذارید تا خاموش باشد.
BASIC_AUTH_USER=nasab
BASIC_AUTH_PASSWORD=یک-رمز-طولانی-و-جدا
```

فقط root و برنامه بتوانند بخوانندش، چون رمز دارد:

```bash
sudo chown root:trade /etc/trade/trade.env && sudo chmod 640 /etc/trade/trade.env
```

### Basic Auth چیست؟

اگر `BASIC_AUTH_USER` و `BASIC_AUTH_PASSWORD` را بگذارید، مرورگر **پیش از باز شدن هر صفحه‌ای** یک نام و رمز می‌پرسد؛ حتی صفحهٔ ورود هم بدون آن دیده نمی‌شود. یک بار که وارد شود، مرورگر آن را تا بسته شدن نگه می‌دارد.

- این یک قفل مشترک برای همه است و جای کاربرها و نقش‌های داخل سیستم را نمی‌گیرد.
- پس از آن، هر کس هنوز با نام کاربری و رمز خودش وارد می‌شود.
- رمز را جدا از رمز کاربرها انتخاب کنید و فقط به کارکنان بدهید.
- برای خاموش کردنش هر دو خط را پاک کنید و برنامه را ری‌استارت کنید (بخش ۵).
- اگر فقط یکی از دو خط پر باشد، برنامه بالا نمی‌آید و خطا می‌دهد.

---

## ۵. اجرای همیشگی با systemd

```bash
sudo nano /etc/systemd/system/trade.service
```

```ini
[Unit]
Description=Nasab Cargo — حواله‌ها و واریزی‌ها
After=network.target

[Service]
User=trade
Group=trade
EnvironmentFile=/etc/trade/trade.env
ExecStart=/opt/trade/trade
WorkingDirectory=/var/lib/trade
Restart=always
RestartSec=3
# حفاظت: برنامه جز پوشهٔ داده‌اش جایی را نمی‌نویسد
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=/var/lib/trade

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now trade
```

```bash
sudo systemctl status trade
```

باید `active (running)` ببینید و در لاگ `trade-management listening on http://127.0.0.1:3100/`.

---

## ۶. ساخت مدیر سیستم (یک بار)

اولین کاربر (مدیر سیستم) را خود فایل اجرایی می‌سازد. رمز را می‌پرسد؛ دست‌کم ۸ نویسه:

```bash
sudo -u trade bash -c 'set -a; . /etc/trade/trade.env; set +a; /opt/trade/trade create-admin sysadmin "مدیر فنی"'
```

بقیهٔ کاربران، از جمله «مدیر» (صاحب کسب‌وکار)، را مدیر سیستم از داخل برنامه می‌سازد: «کاربران و نقش‌ها».

> اگر روزی همهٔ مدیران سیستم قفل شدند، همین دستور با یک نام کاربری تازه یک مدیر سیستم دیگر می‌سازد.

---

## ۷. nginx و HTTPS

```bash
sudo nano /etc/nginx/sites-available/trade
```

```nginx
server {
    listen 80;
    server_name app.example.com;

    # رسیدها تا ۱۰ مگابایت آپلود می‌شوند
    client_max_body_size 25m;

    location / {
        proxy_pass http://127.0.0.1:3100;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        # ساخت PDF صورتحساب‌های بلند چند ثانیه طول می‌کشد
        proxy_read_timeout 120s;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/trade /etc/nginx/sites-enabled/ && sudo rm -f /etc/nginx/sites-enabled/default
```

```bash
sudo nginx -t && sudo systemctl reload nginx
```

پیش از گرفتن گواهی، رکورد DNS از نوع A برای `app.example.com` باید به `SERVER_IP` اشاره کند:

```bash
sudo certbot --nginx -d app.example.com --redirect -m you@example.com --agree-tos -n
```

certbot پیکربندی nginx را برای HTTPS و انتقال از http به https خودش عوض می‌کند و تمدید گواهی هم خودکار است. برای امتحان تمدید:

```bash
sudo certbot renew --dry-run
```

حالا `https://app.example.com` را باز کنید. اگر Basic Auth روشن است، اول آن نام و رمز پرسیده می‌شود و بعد صفحهٔ ورود می‌آید.

---

## ۷-ب. Apache به‌جای nginx

اگر روی سرور Apache دارید (یا ترجیحش می‌دهید)، این بخش جای بخش ۷ را می‌گیرد؛ nginx را نصب نکنید. برنامه و بقیهٔ مراحل یکی است.

```bash
sudo apt install -y apache2 certbot python3-certbot-apache
```

ماژول‌های پراکسی:

```bash
sudo a2enmod proxy proxy_http headers ssl rewrite
```

دیوار آتش (به‌جای `Nginx Full`):

```bash
sudo ufw allow 'Apache Full'
```

```bash
sudo nano /etc/apache2/sites-available/trade.conf
```

```apache
<VirtualHost *:80>
    ServerName app.example.com

    ProxyPreserveHost On
    ProxyPass        / http://127.0.0.1:3100/
    ProxyPassReverse / http://127.0.0.1:3100/

    # آی‌پی واقعی کاربر و http/https برای برنامه (با TRUST_PROXY=1)
    RequestHeader set X-Forwarded-Proto expr=%{REQUEST_SCHEME}
    RequestHeader set X-Real-IP expr=%{REMOTE_ADDR}

    # رسیدها تا ۱۰ مگابایت آپلود می‌شوند
    LimitRequestBody 26214400
    # ساخت PDF صورتحساب‌های بلند چند ثانیه طول می‌کشد
    ProxyTimeout 120

    ErrorLog ${APACHE_LOG_DIR}/trade-error.log
    CustomLog ${APACHE_LOG_DIR}/trade-access.log combined
</VirtualHost>
```

```bash
sudo a2ensite trade && sudo a2dissite 000-default
```

```bash
sudo apache2ctl configtest && sudo systemctl reload apache2
```

HTTPS، مثل nginx با certbot (رکورد DNS باید از قبل به سرور اشاره کند):

```bash
sudo certbot --apache -d app.example.com --redirect -m you@example.com --agree-tos -n
```

certbot یک فایل `trade-le-ssl.conf` برای پورت 443 می‌سازد که همین تنظیمات پراکسی را دارد. خطاهای Apache:

```bash
sudo tail -f /var/log/apache2/trade-error.log
```

> Basic Auth خود برنامه (بخش ۴) پشت Apache هم کار می‌کند؛ Apache سرآیند `Authorization` را دست‌نخورده به برنامه می‌دهد. آن را در Apache دوباره تنظیم نکنید، وگرنه نام و رمز دو بار پرسیده می‌شود.

---

## ۸. بکاپ روزانه

> برای بکاپ چندباره در روز، رمزگذاری‌شده و با یک نسخه روی Google Drive، [BACKUP.md](BACKUP.md) (restic) را دنبال کنید و این بخش را رد کنید. این بخش ساده‌ترین راه است.

همه‌چیز در `/var/lib/trade/trade.db` است. دستور `.backup` در sqlite3 حتی وقتی برنامه روشن است یک کپی سالم می‌گیرد. این اسکریپت هر روز بکاپ می‌گیرد و بکاپ‌های قدیمی‌تر از ۳۰ روز را پاک می‌کند:

```bash
sudo nano /etc/cron.daily/trade-backup
```

```bash
#!/bin/sh
set -e
stamp=$(date +%Y-%m-%d)
sqlite3 /var/lib/trade/trade.db ".backup '/var/backups/trade/trade-$stamp.db'"
gzip -f "/var/backups/trade/trade-$stamp.db"
find /var/backups/trade -name 'trade-*.db.gz' -mtime +30 -delete
```

```bash
sudo chmod 755 /etc/cron.daily/trade-backup && sudo /etc/cron.daily/trade-backup && ls -lh /var/backups/trade
```

بکاپ روی همان سرور در برابر از دست رفتن سرور کافی نیست؛ بکاپ‌ها را مرتب به جای دیگری هم ببرید. برای نمونه، روی سیستم خودتان:

```bash
rsync -av ubuntu@SERVER_IP:/var/backups/trade/ ./trade-backups/
```

### برگرداندن یک بکاپ

```bash
sudo systemctl stop trade
```

```bash
sudo -u trade sh -c 'gunzip -c /var/backups/trade/trade-2026-11-19.db.gz > /var/lib/trade/trade.db && rm -f /var/lib/trade/trade.db-wal /var/lib/trade/trade.db-shm'
```

```bash
sudo systemctl start trade
```

---

## ۹. به‌روزرسانی به نسخهٔ تازه

روی سیستم خودتان نسخهٔ تازه را بسازید (بخش ۱) و بفرستید:

```bash
scp dist/trade-linux-x64 ubuntu@SERVER_IP:/tmp/trade
```

روی سرور: اول بکاپ، بعد جایگزینی و ری‌استارت. تغییرات پایگاه‌داده (مایگریشن‌ها) هنگام روشن شدن خودکار اجرا می‌شوند.

```bash
sudo /etc/cron.daily/trade-backup
```

```bash
sudo install -o root -g root -m 755 /tmp/trade /opt/trade/trade && rm /tmp/trade && sudo systemctl restart trade
```

```bash
sudo systemctl status trade --no-pager
```

اگر نسخهٔ تازه مشکل داشت، فایل اجرایی قبلی را برگردانید و بکاپ همان روز را بازگردانید (بخش ۸)، چون ممکن است مایگریشن تازه پایگاه‌داده را تغییر داده باشد.

---

## ۱۰. لاگ‌ها و عیب‌یابی

```bash
sudo journalctl -u trade -f
```

```bash
sudo journalctl -u trade --since "1 hour ago" --no-pager
```

اینکه خود برنامه زنده است، از روی سرور (پشت Basic Auth یک `401` هم نشانهٔ زنده بودن است):

```bash
curl -i http://127.0.0.1:3100/api/health
```

| نشانه                                                   | علت معمول                                                                                                                                                                                                          |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `502 Bad Gateway` از nginx                              | برنامه روشن نیست: `systemctl status trade` و `journalctl -u trade`                                                                                                                                                 |
| برنامه بالا نمی‌آید و در لاگ از `BASIC_AUTH` می‌گوید    | فقط یکی از `BASIC_AUTH_USER` و `BASIC_AUTH_PASSWORD` پر است                                                                                                                                                        |
| «درخواست از مبدأ نامعتبر است»                           | `APP_ORIGIN` با نشانی‌ای که در مرورگر باز می‌کنید یکی نیست (http/https یا دامنه)                                                                                                                                   |
| ورود انجام می‌شود ولی بلافاصله بیرون می‌اندازد          | `APP_ORIGIN` با `https` است ولی سایت روی http باز شده؛ HTTPS را راه بیندازید                                                                                                                                       |
| همه با «تلاش‌های ورود زیاد بود» روبه‌رو می‌شوند         | `TRUST_PROXY=1` نیست و همه از دید برنامه یک آی‌پی دارند                                                                                                                                                            |
| آپلود رسید خطای `413` می‌دهد                            | `client_max_body_size` در nginx کم است                                                                                                                                                                             |
| `status=203/EXEC` در systemd یا `Exec format error`     | فایل اجرایی برای این سرور ساخته نشده (مثلاً نسخهٔ Mac فرستاده شده). روی سرور `file /opt/trade/trade` باید `ELF ... x86-64` بگوید؛ وگرنه `dist/trade-linux-x64` را بفرستید (بخش ۳)                                  |
| `Failed to execute /opt/trade/trade: Permission denied` | فایل یا پوشه برای کاربر `trade` قابل اجرا نیست: `sudo chmod 755 /opt /opt/trade /opt/trade/trade` (با `namei -l /opt/trade/trade` ببینید کدام بسته است). اگر ماند، `findmnt -T /opt/trade` نباید `noexec` نشان دهد |
| `permission denied` روی پایگاه‌داده                     | مالک `/var/lib/trade` باید `trade` باشد: `sudo chown -R trade:trade /var/lib/trade`                                                                                                                                |

---

## پیوست: اجرا از روی کد، بدون فایل اجرایی

اگر ساختن فایل اجرایی ممکن نبود، Bun را برای همهٔ کاربران سرور در `/usr/local` نصب کنید. نصب در پوشهٔ خانگی کار نمی‌کند، چون systemd با `ProtectHome` آن را از برنامه پنهان می‌کند:

```bash
curl -fsSL https://bun.sh/install | sudo BUN_INSTALL=/usr/local bash
```

```bash
sudo git clone <آدرس مخزن> /opt/trade-src && cd /opt/trade-src && sudo bun install && sudo bun run build:js
```

در فایل systemd فقط `ExecStart` را عوض کنید:

```ini
ExecStart=/usr/local/bin/bun /opt/trade-src/dist/bun/index.js
```

ساخت مدیر سیستم در این حالت:

```bash
cd /opt/trade-src && sudo -u trade bash -c 'set -a; . /etc/trade/trade.env; set +a; /usr/local/bin/bun scripts/create-admin.ts sysadmin "مدیر فنی"'
```

به‌روزرسانی: `git pull`، دوباره `bun install` و `bun run build:js`، و `systemctl restart trade`.
