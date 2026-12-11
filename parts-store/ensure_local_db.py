import os

import psycopg
from psycopg.errors import DuplicateDatabase


def main():
    if os.environ.get("PARTS_DB_HOST") != "127.0.0.1" or os.environ.get("PARTS_DB_NAME") != "autocontour_parts":
        raise SystemExit("This command prepares the local catalog database only.")
    with psycopg.connect(
        dbname="postgres",
        host="127.0.0.1",
        port=os.environ["PARTS_DB_PORT"],
        user=os.environ["PARTS_DB_USER"],
        password=os.environ["PARTS_DB_PASSWORD"],
        connect_timeout=5,
        autocommit=True,
    ) as connection:
        try:
            connection.execute("CREATE DATABASE autocontour_parts")
        except DuplicateDatabase:
            pass


if __name__ == "__main__":
    main()
