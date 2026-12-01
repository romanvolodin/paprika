# Восстановление данных из бэкапа

Команды выполняются в корне репозитория.

Данные:

```sh
docker compose -f compose.dev.yaml exec -T pg sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"'
docker compose -f compose.dev.yaml exec -T pg sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < /path/to/paprika.sql
```

Файлы:

```sh
rsync -ahr --progress /path/to/backup/media/ ./backend/media/
```
