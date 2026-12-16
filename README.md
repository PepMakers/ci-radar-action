# CIRadar GitHub Action (Free Marketplace Lead Magnet)

Бесплатный GitHub Action для публикации в **GitHub Marketplace**. Запускается по расписанию (раз в неделю) или вручную (`workflow_dispatch`) и выводит в **GitHub Job Summary** отчет по расходам GitHub Actions, флаки-ретраям и YAML-оптимизациям со ссылкой на `https://ci.pepmakers.com`.

## Как пользователи подключают Action (4 строчки YAML)

```yaml
name: Weekly CI Cost & Flaky Audit
on:
  schedule:
    - cron: "0 9 * * 1" # Every Monday at 09:00 UTC
  workflow_dispatch:

permissions:
  actions: read
  contents: read

jobs:
  ci-radar-audit:
    runs-on: ubuntu-latest
    steps:
      - uses: pepmakers/ci-radar-action@v1
        with:
          days: 30
```

## Как опубликовать в GitHub Marketplace (3 минуты)

1. Создай пустой публичный репозиторий **`github.com/pepmakers/ci-radar-action`** (без README и .gitignore).
2. В терминале скопируй собранный `node20`-бандл (нулевые зависимости, работает на любом раннере GitHub) и запушь его:

```bash
cd apps/ci-radar/packages/action
pnpm run build

mkdir -p /tmp/ci-radar-action
cp action.yml LICENSE README.md package.json /tmp/ci-radar-action/
cp -R dist /tmp/ci-radar-action/dist

cd /tmp/ci-radar-action
git init -b main
git add .
git commit -m "feat: initial CIRadar GitHub Actions Cost & Flaky Audit Action v1.0.0"
git remote add origin https://github.com/pepmakers/ci-radar-action.git
git push -u origin main
git tag -a v1.0.0 -m "v1.0.0"
git tag -f v1
git push origin v1.0.0 v1
```

3. На GitHub открой **`pepmakers/ci-radar-action` -> Releases -> Draft a new release**:
   - Выбери тег **`v1.0.0`**.
   - Поставь галочку **"Publish this Action to the GitHub Marketplace"**.
   - Категории: **Continuous integration** и **Monitoring**.
   - Нажми **Publish release**.
