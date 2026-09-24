# Noroset

پلتفرم نورست؛ monorepo با npm workspaces (`apps/frontend` و `apps/backend`).

> پروژه فقط در حالت **توسعه (development)** اجرا می‌شود.

## شروع سریع توسعه

پایگاه‌داده و pgAdmin در Docker اجرا می‌شوند؛ فرانت‌اند و بک‌اند به‌صورت native روی هاست اجرا می‌شوند تا hot reload واقعی داشته باشند.

```bash
npm run dev:up        # postgres + pgAdmin در Docker، frontend/backend به‌صورت native
npm run dev:resume    # ادامه از state موجود بدون ری‌استارت سرویس‌های در حال اجرا
npm run dev:status
npm run dev:logs      # npm run dev:logs -- -f backend
npm run dev:migrate   # اجرای migrationهای Drizzle
npm run dev:down
npm run dev:restart
```

پورت‌ها (فقط لوکال): `frontend :3200` ، `backend :4100` ، `postgres :5432` ، `pgAdmin :5050` — همگی روی `127.0.0.1`.

PID و لاگ فرآیندهای native در `infra/run/*.pid` و `infra/run/*.log` نگه‌داری می‌شوند (gitignore شده).

# skills
(`./.agents/skills/database-skill.md`)
(`./.agents/skills/frontend-skill.md`)
