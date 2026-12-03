import os

import pyfabricops as pf
from dotenv import load_dotenv

load_dotenv()

workspace = os.environ.get("WORKSPACE_NAME") or os.environ.get("WORKSPACE_ID")

if not workspace:
    raise ValueError("Workspace name or ID must be set in environment variables.")

pf.set_auth_provider('oauth')
pf.setup_logging(level="INFO", format_style="default")

pf.deploy_all_items(
    workspace=workspace,
    path="./fabric-workspace",
    item_types=["Lakehouse", "Notebook", "SemanticModel", "Report"]
)  
