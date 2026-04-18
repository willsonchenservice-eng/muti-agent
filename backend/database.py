import aiosqlite
import os

DB_PATH = os.path.join(os.path.dirname(__file__), "data.db")


class Database:
    def __init__(self):
        self._conn: aiosqlite.Connection | None = None

    async def connect(self):
        self._conn = await aiosqlite.connect(DB_PATH)
        self._conn.row_factory = aiosqlite.Row

    async def execute(self, sql: str, *args):
        await self._conn.execute(sql, args)
        await self._conn.commit()

    async def fetch_all(self, sql: str, *args):
        async with self._conn.execute(sql, args) as cur:
            return await cur.fetchall()

    async def fetch_one(self, sql: str, *args):
        async with self._conn.execute(sql, args) as cur:
            return await cur.fetchone()


db = Database()


async def init_db():
    await db.connect()
    await db._conn.executescript("""
        CREATE TABLE IF NOT EXISTS agents (
            id          TEXT PRIMARY KEY,
            name        TEXT NOT NULL,
            type        TEXT NOT NULL,
            working_dir TEXT DEFAULT '~',
            extra_args  TEXT DEFAULT '[]',
            created_at  TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS tasks (
            id          TEXT PRIMARY KEY,
            title       TEXT NOT NULL,
            description TEXT DEFAULT '',
            agent_id    TEXT NOT NULL,
            status      TEXT DEFAULT 'pending',
            output_log  TEXT DEFAULT '',
            created_at  TEXT NOT NULL,
            updated_at  TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS messages (
            id         TEXT PRIMARY KEY,
            task_id    TEXT NOT NULL,
            role       TEXT NOT NULL,
            content    TEXT NOT NULL,
            timestamp  TEXT NOT NULL
        );
    """)
    await db._conn.commit()
