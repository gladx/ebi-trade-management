# بکاپ با restic و Google Drive

این راهنما جای بخش ۸ [DEPLOY.md](DEPLOY.md) را می‌گیرد. همهٔ داده‌ها، رسیدها هم، در یک فایل است: `/var/lib/trade/trade.db`.

## طرح کلی

|          | مخزن محلی                                       | مخزن Google Drive                                     |
| -------- | ----------------------------------------------- | ----------------------------------------------------- |
| جا       | `/var/backups/trade/restic`                     | `gdrive:trade-restic`                                 |
| زمان     | هر ۴ ساعت                                       | هر شب ساعت ۲۳:۳۰                                      |
| نگه‌داری | ۱۲ بکاپ آخر (۲ روز) + یکی برای هر روز تا ۱۴ روز | یکی برای هر روز تا ۳۰ روز + یکی برای هر ماه تا ۱۰ سال |
| برای     | برگشت سریع بعد از اشتباه کاربر                  | وقتی سرور از دست رفته                                 |

- هر بار اول با `sqlite3 .backup` یک کپی سالم از دیتابیس گرفته می‌شود (دیتابیس در حالت WAL است و از فایل زنده نباید مستقیم بکاپ گرفت)، سالم بودنش بررسی می‌شود، بعد restic از آن کپی بکاپ می‌گیرد.
- دو مخزن از هم مستقل‌اند: خرابی یا پاک شدن یکی به دیگری نمی‌رسد.
- restic داده‌های تکراری را یک بار نگه می‌دارد. هر بکاپ فقط تغییرات را اضافه می‌کند و حجم هر مخزن نزدیک به حجم خود دیتابیس می‌ماند. فشرده‌سازی خودکار restic روشن است؛ `--compression` لازم نیست و کپی را gzip نکنید.
- `--keep-monthly` آخرین بکاپ هر ماه را نگه می‌دارد.
- همراه دیتابیس، `/etc/trade/trade.env` و `trade.service` هم بکاپ گرفته می‌شوند. مخزن‌ها رمزگذاری‌شده‌اند.

همهٔ دستورها با `sudo` روی سرور اجرا می‌شوند، مگر جایی که گفته شده روی سیستم خودتان.

---

## ۱. نصب

```bash
sudo apt update && sudo apt install -y restic rclone sqlite3 curl jq
```

```bash
restic version && rclone version | head -1
```

restic باید 0.14 یا تازه‌تر باشد (Ubuntu 24.04: 0.16).

منطقهٔ زمانی سرور، تا «پایان روز» ساعت ایران باشد:

```bash
sudo timedatectl set-timezone Asia/Tehran && timedatectl
```

پوشهٔ تنظیمات بکاپ، فقط برای root:

```bash
sudo install -d -m 700 /etc/trade-backup
```

پوشهٔ بکاپ‌ها: مال root، ولی کاربر `trade` باید بتواند از آن رد شود تا کپی دیتابیس را خودش بنویسد (`711`: بقیه نمی‌توانند فهرست داخلش را ببینند؛ restic مخزن را با `700` می‌سازد):

```bash
sudo install -d -o root -g root -m 711 /var/backups/trade
```

---

## ۲. رمز مخزن‌ها

```bash
sudo sh -c 'umask 077; openssl rand -base64 32 > /etc/trade-backup/restic-password'
```

```bash
sudo cat /etc/trade-backup/restic-password
```

> **این رمز را همین حالا بیرون از سرور نگه دارید** (مدیر رمز، و یک نسخهٔ کاغذی پیش مدیر). بدون آن هیچ بکاپی باز نمی‌شود، و اگر فقط روی همین سرور باشد، با از دست رفتن سرور بکاپ‌ها هم از دست رفته‌اند. هر دو مخزن همین رمز را دارند.

---

## ۳. اتصال rclone به Google Drive

اول ببینید سرور به Google دسترسی دارد (روی برخی سرورهای داخل ایران ندارد):

```bash
curl -sS -o /dev/null -w '%{http_code}\n' https://www.googleapis.com/drive/v3/about
```

`401` یا `403` یعنی دسترسی هست. اگر خطای اتصال یا timeout داد، Google Drive از این سرور کار نمی‌کند؛ به‌جایش یک فضای S3 یا سرور دوم با SFTP لازم است.

سرور مرورگر ندارد، پس ورود به حساب Google روی سیستم خودتان انجام می‌شود. **روی سیستم خودتان** rclone را نصب کنید (Mac):

```bash
brew install rclone
```

**روی سرور** تنظیم را شروع کنید:

```bash
sudo rclone --config /etc/trade-backup/rclone.conf config
```

جواب‌ها:

| پرسش                                             | جواب                                                                            |
| ------------------------------------------------ | ------------------------------------------------------------------------------- |
| `n/s/q>`                                         | `n` (remote تازه)                                                               |
| `name>`                                          | `gdrive`                                                                        |
| `Storage>`                                       | `drive` (Google Drive)                                                          |
| `client_id>` و `client_secret>`                  | خالی، Enter                                                                     |
| `scope>`                                         | `drive.file`: rclone فقط فایل‌هایی را می‌بیند که خودش ساخته، نه بقیهٔ Drive شما |
| `service_account_file>`                          | خالی                                                                            |
| `Edit advanced config?`                          | `n`                                                                             |
| هر پرسش دیگری                                    | Enter (پیش‌فرض)                                                                 |
| `Use web browser to automatically authenticate?` | `n`                                                                             |

rclone یک دستور مثل `rclone authorize "drive" "eyJ..."` نشان می‌دهد. **همان را روی سیستم خودتان** اجرا کنید؛ مرورگر باز می‌شود، با حساب Google که بکاپ‌ها باید در آن باشد وارد شوید و اجازه بدهید. خروجی (یک JSON طولانی) را در سرور جلوی `config_token>` بچسبانید.

| پرسش                                | جواب |
| ----------------------------------- | ---- |
| `Configure this as a Shared Drive?` | `n`  |
| `Keep this "gdrive" remote?`        | `y`  |
| `n/s/q>`                            | `q`  |

```bash
sudo chmod 600 /etc/trade-backup/rclone.conf
```

امتحان:

```bash
sudo rclone --config /etc/trade-backup/rclone.conf mkdir gdrive:trade-restic && sudo rclone --config /etc/trade-backup/rclone.conf lsd gdrive:
```

باید پوشهٔ `trade-restic` را ببینید. در Google Drive هم دیده می‌شود.

---

## ۴. تنظیمات و ساخت مخزن‌ها

```bash
sudo nano /etc/trade-backup/env
```

```bash
RESTIC_PASSWORD_FILE=/etc/trade-backup/restic-password
RCLONE_CONFIG=/etc/trade-backup/rclone.conf
LOCAL_REPO=/var/backups/trade/restic
REMOTE_REPO=rclone:gdrive:trade-restic
# اختیاری، بخش ۷: نشانی‌های healthchecks.io
HC_LOCAL=
HC_REMOTE=
HC_CHECK=
```

```bash
sudo chmod 600 /etc/trade-backup/env
```

ساخت دو مخزن:

```bash
sudo bash -c 'set -a; . /etc/trade-backup/env; restic -r "$LOCAL_REPO" init'
```

```bash
sudo bash -c 'set -a; . /etc/trade-backup/env; restic -r "$REMOTE_REPO" init'
```

هر دو باید بگویند `created restic repository`.

---

## ۵. اسکریپت بکاپ

```bash
sudo nano /usr/local/sbin/trade-backup
```

```bash
#!/bin/bash
# trade-backup local|remote|check — see BACKUP.md
set -euo pipefail
set -a
. /etc/trade-backup/env
set +a

target="${1:-}"
case "$target" in
  local)
    export RESTIC_REPOSITORY="$LOCAL_REPO"
    keep=(--keep-last 12 --keep-daily 14)
    hc="${HC_LOCAL:-}"
    ;;
  remote)
    export RESTIC_REPOSITORY="$REMOTE_REPO"
    keep=(--keep-daily 30 --keep-monthly 120)
    hc="${HC_REMOTE:-}"
    ;;
  check)
    hc="${HC_CHECK:-}"
    ;;
  *)
    echo "usage: trade-backup local|remote|check" >&2
    exit 2
    ;;
esac

hc_ping() { [ -n "$hc" ] && curl -fsS -m 10 --retry 3 -o /dev/null "$hc$1" || true; }
trap 'hc_ping /fail' ERR
hc_ping /start

if [ "$target" = check ]; then
  restic -r "$LOCAL_REPO" check
  restic -r "$REMOTE_REPO" check --read-data-subset=5%
  hc_ping ''
  exit 0
fi

# A consistent copy of the live database (WAL mode): never back up trade.db itself. It is made as the
# app's user: sqlite3 as root could leave root-owned trade.db-wal/-shm files the app then cannot open.
work="/var/backups/trade/work-$target"
rm -rf "$work"
install -d -o trade -g trade -m 700 "$work"
runuser -u trade -- sqlite3 /var/lib/trade/trade.db ".backup '$work/trade.db'"
# One self-contained file: the copy leaves WAL mode, so no trade.db-wal is needed beside it.
runuser -u trade -- sqlite3 "$work/trade.db" 'PRAGMA journal_mode = DELETE;' >/dev/null
rm -f "$work/trade.db-wal" "$work/trade.db-shm"
result=$(sqlite3 "$work/trade.db" 'PRAGMA integrity_check;')
if [ "$result" != ok ]; then
  echo "integrity check failed: $result" >&2
  false
fi
cp /etc/trade/trade.env /etc/systemd/system/trade.service "$work/"

restic backup --host trade "$work"
restic forget --host trade --prune "${keep[@]}"
rm -rf "$work"
hc_ping ''
```

```bash
sudo chmod 700 /usr/local/sbin/trade-backup
```

اولین اجرا، دستی:

```bash
sudo trade-backup local && sudo trade-backup remote
```

```bash
sudo bash -c 'set -a; . /etc/trade-backup/env; restic -r "$LOCAL_REPO" snapshots; restic -r "$REMOTE_REPO" snapshots'
```

در هر مخزن باید یک snapshot ببینید.

---

## ۶. زمان‌بندی با systemd

یک سرویس برای هر سه کار:

```bash
sudo nano /etc/systemd/system/trade-backup@.service
```

```ini
[Unit]
Description=Trade backup (%i)
Wants=network-online.target
After=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/trade-backup %i
Nice=10
IOSchedulingClass=idle
```

هر ۴ ساعت، محلی:

```bash
sudo nano /etc/systemd/system/trade-backup-local.timer
```

```ini
[Unit]
Description=Trade backup to the local repository every 4 hours

[Timer]
OnCalendar=*-*-* 00/4:00:00
Persistent=true
Unit=trade-backup@local.service

[Install]
WantedBy=timers.target
```

هر شب، Google Drive:

```bash
sudo nano /etc/systemd/system/trade-backup-remote.timer
```

```ini
[Unit]
Description=Trade backup to Google Drive every night

[Timer]
OnCalendar=*-*-* 23:30:00
Persistent=true
Unit=trade-backup@remote.service

[Install]
WantedBy=timers.target
```

هر هفته، بررسی سلامت هر دو مخزن (جمعه‌ها ساعت ۲:۳۰، بین دو بکاپ محلی تا قفل مخزن با هم برخورد نکند؛ از مخزن Google Drive هر بار ۵٪ داده‌ها واقعاً خوانده می‌شود):

```bash
sudo nano /etc/systemd/system/trade-backup-check.timer
```

```ini
[Unit]
Description=Weekly check of the trade backup repositories

[Timer]
OnCalendar=Fri *-*-* 02:30:00
Persistent=true
Unit=trade-backup@check.service

[Install]
WantedBy=timers.target
```

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now trade-backup-local.timer trade-backup-remote.timer trade-backup-check.timer
```

```bash
systemctl list-timers 'trade-backup*'
```

`Persistent=true` یعنی اگر سرور سر وقت خاموش بوده، بکاپ عقب‌افتاده بعد از روشن شدن اجرا می‌شود.

اگر از بخش ۸ DEPLOY.md بکاپ cron ساخته بودید، حذفش کنید (فایل‌های قدیمی در `/var/backups/trade` می‌مانند تا خودتان پاکشان کنید):

```bash
sudo rm -f /etc/cron.daily/trade-backup
```

لاگ بکاپ‌ها:

```bash
journalctl -u 'trade-backup@*' -n 50 --no-pager
```

---

## ۷. خبر از شکست بکاپ (پیشنهادی)

بکاپی که بی‌صدا از کار افتاده، از نبود بکاپ بدتر است. [healthchecks.io](https://healthchecks.io) رایگان است و اگر بکاپ شکست بخورد یا سر وقت نرسد، ایمیل یا پیام تلگرام می‌فرستد.

۱. سه check بسازید:

| check          | Period  | Grace   |
| -------------- | ------- | ------- |
| `trade local`  | 4 hours | 1 hour  |
| `trade remote` | 1 day   | 2 hours |
| `trade check`  | 7 days  | 1 day   |

۲. نشانی ping هر کدام (`https://hc-ping.com/…`) را جلوی `HC_LOCAL`، `HC_REMOTE` و `HC_CHECK` در `/etc/trade-backup/env` بگذارید.

۳. امتحان:

```bash
sudo trade-backup local
```

check باید سبز شود.

---

## ۸. بازگردانی

متغیرها را یک بار در همان پوسته بارگذاری کنید:

```bash
sudo -i
```

```bash
set -a; . /etc/trade-backup/env; set +a
```

فهرست بکاپ‌ها (`-r "$REMOTE_REPO"` برای Google Drive):

```bash
restic -r "$LOCAL_REPO" snapshots
```

بیرون کشیدن یکی از آن‌ها (`latest` یا شناسهٔ ۸ حرفی ستون `ID`):

```bash
rm -rf /tmp/restore && restic -r "$LOCAL_REPO" restore latest --target /tmp/restore
```

```bash
find /tmp/restore -name trade.db
```

```bash
sqlite3 /tmp/restore/var/backups/trade/work-local/trade.db 'PRAGMA integrity_check;'
```

باید `ok` بگوید. (از مخزن Google Drive، مسیر `work-remote` است.)

جایگزینی: برنامه را ببندید، دیتابیس فعلی را کنار بگذارید (پاک نکنید) و بکاپ را جایش بگذارید:

```bash
systemctl stop trade
```

```bash
mkdir -p /var/backups/trade/replaced && mv /var/lib/trade/trade.db* /var/backups/trade/replaced/
```

```bash
install -o trade -g trade -m 640 /tmp/restore/var/backups/trade/work-local/trade.db /var/lib/trade/trade.db
```

```bash
systemctl start trade && systemctl status trade --no-pager
```

```bash
rm -rf /tmp/restore
```

### روی یک سرور تازه

وقتی سرور قبلی از دست رفته:

۱. سرور را طبق بخش‌های ۲ تا ۵ DEPLOY.md آماده کنید، بدون ساختن کاربر مدیر (کاربرها در بکاپ هستند).

۲. بخش ۱ همین راهنما را اجرا کنید.

۳. رمز مخزن را از نسخهٔ بیرون از سرور در `/etc/trade-backup/restic-password` بگذارید.

۴. rclone را دوباره به همان حساب Google وصل کنید (بخش ۳، بدون `mkdir`). فایل `env` را هم دوباره بسازید (بخش ۴، بدون `init`).

۵. از Google Drive بازگردانی کنید:

```bash
restic -r "$REMOTE_REPO" restore latest --target /tmp/restore
```

`trade.env` و `trade.service` در همان پوشه‌اند و می‌شود آن‌ها را هم از بکاپ برداشت.

۶. دیتابیس را مثل بالا سر جایش بگذارید.

۷. Apache را تنظیم کنید و DNS دامنه را به سرور تازه برگردانید.

### امتحان ماهانهٔ بازگردانی

ماهی یک بار `sudo trade-backup-report` را اجرا کنید (بخش ۱۰). آخرین بکاپ Google Drive را در یک پوشهٔ موقت بازگردانی می‌کند، سالم بودنش را بررسی می‌کند و با دیتابیس زنده مقایسه‌اش می‌کند. به برنامه دست نمی‌زند.

---

## ۹. حجم و نگه‌داری

حجم مخزن‌ها:

```bash
restic -r "$LOCAL_REPO" stats --mode raw-data
```

```bash
du -sh /var/backups/trade/restic
```

- حجم هر مخزن نزدیک به حجم دیتابیس است و با تعداد بکاپ‌ها چند برابر نمی‌شود. بیشترِ حجم مال رسیدهاست: عکس‌ها زیر ۱ مگابایت، PDF ها تا ۱۰ مگابایت. روزی ۳۰ رسید حدود ۴ تا ۵ گیگابایت در سال است.
- `forget --prune` فضای زیادی آزاد نمی‌کند، چون رسیدها پاک نمی‌شوند و در بکاپ‌های تازه‌تر هم هستند. پس بکاپ‌های ماهانهٔ قدیمی تقریباً هزینه‌ای ندارند.
- فضای خالی دیسک سرور را گاهی ببینید (`df -h /var`): مخزن محلی و کپی موقت هر بکاپ، هر کدام به اندازهٔ دیتابیس جا لازم دارند.

| نشانه                                             | علت معمول                                                                                                                    |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `repository is already locked`                    | یک بکاپ نیمه‌کاره (مثلاً بعد از قطع برق) قفل را نگه داشته است. وقتی بکاپی در حال اجرا نیست: `restic -r "$LOCAL_REPO" unlock` |
| `wrong password or no key found`                  | `restic-password` با رمز زمان ساخت مخزن یکی نیست                                                                             |
| خطای `token expired` یا `invalid_grant` از rclone | اجازهٔ Google پس گرفته شده یا منقضی شده: `sudo rclone --config /etc/trade-backup/rclone.conf config reconnect gdrive:`       |
| `integrity check failed`                          | دیتابیس اصلی مشکل دارد؛ بکاپ گرفته نشده تا بکاپ‌های سالم قبلی بمانند. پیش از هر کاری از `/var/lib/trade` یک کپی بگیرید       |

---

## ۱۰. گزارش بکاپ‌ها و امتحان بازگردانی

اسکریپت `deploy/trade-backup-report` در مخزن کد، در یک گزارش نشان می‌دهد:

- **دیتابیس زنده:** حجم (و WAL و فضای بی‌استفاده)، تعداد و حجم رسیدها، عکس‌ها، مشتریان، فروشندگان، واریزی‌ها، حواله‌ها (و باز)، فاکتورها، پرداخت‌ها، یادداشت‌ها (و کارهای باز)، صورتحساب‌ها، کاربران، سطرهای لاگ و آخرین تغییر، و فضای خالی دیسک
- **زمان‌بندی:** نتیجهٔ آخرین اجرا و زمان اجرای بعدی هر سه timer
- **هر دو مخزن:** تعداد snapshot ها، حجم ذخیره‌شده و نسبت فشرده‌سازی، و فهرست ۱۲ snapshot آخر با زمان و سن (در restic 0.17 به بعد حجم هر کدام هم)؛ اگر آخرین بکاپ دیرتر از انتظار باشد هشدار می‌دهد
- **امتحان بازگردانی:** آخرین snapshot Google Drive را در `/var/tmp` بیرون می‌کشد، `integrity_check` و `foreign_key_check` می‌گیرد، تعداد مایگریشن‌ها و سطرهای هر جدول را با دیتابیس زنده مقایسه می‌کند، و در پایان پوشهٔ موقت را پاک می‌کند

متن‌های گزارش انگلیسی‌اند، چون ترمینال‌ها متن راست‌به‌چپ و ستون‌های فارسی را درست نشان نمی‌دهند.

نصب، روی سیستم خودتان در پوشهٔ پروژه:

```bash
scp deploy/trade-backup-report ubuntu@SERVER_IP:/tmp/
```

روی سرور:

```bash
sudo install -o root -g root -m 755 /tmp/trade-backup-report /usr/local/sbin/trade-backup-report && rm /tmp/trade-backup-report
```

اجرا:

```bash
sudo trade-backup-report
```

فقط فهرست، بدون امتحان بازگردانی:

```bash
sudo trade-backup-report --no-restore
```

- پایان گزارش یکی از سه حالت است: سبز (همه‌چیز درست است)، زرد (هشدار؛ مثلاً بکاپی دیر شده) یا قرمز (مشکل؛ مثلاً بازگردانی نشد). در حالت قرمز اسکریپت با کد `1` تمام می‌شود.
- امتحان بازگردانی به اندازهٔ دو برابر حجم دیتابیس فضای خالی در `/var/tmp` لازم دارد و از Google Drive به اندازهٔ دیتابیس دانلود می‌کند.
- دیتابیس زنده با کاربر `trade` خوانده می‌شود، نه root.
