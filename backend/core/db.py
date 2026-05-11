"""MongoDB client and database handle.

The Motor client is created at import time using MONGO_URL + DB_NAME from
/app/backend/.env. server.py keeps owning the .close() call on shutdown
through the same `client` reference exported here.
"""
import os
from pathlib import Path
from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient

ROOT_DIR = Path(__file__).parent.parent
load_dotenv(ROOT_DIR / '.env')

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]
