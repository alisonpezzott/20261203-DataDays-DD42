# From Insight to Action

This repository builds an **Order Risk** analytics scenario in Microsoft Fabric and an **Order Desk** Fabric App that lets a team act on at-risk orders.

The semantic model remains read-only and supplies the operational numbers. The app reads those numbers through Microsoft Fabric's delegated semantic-model connector and stores team actions in its own app database.

## What you get

- A Lakehouse named `OrderRisk` with fictional order, customer, product, and date data.
- An `Order Risk` semantic model with at-risk measures.
- An `Order Risk` report with three KPIs and a risk breakdown.
- An `order-risk` data app that lists at-risk orders and supports team actions.

The data is fictional and fixed to December 1, 2026, so the expected results remain stable:

| Metric | Expected value |
|---|---:|
| Orders | 2,600 |
| Open orders | 73 |
| At-risk orders | 48 |
| At-risk value | $677,770 |
| Priority at-risk orders | 32 |
| Priority at-risk value | $554,820 |
| Late orders | 30 |

## Repository layout

```text
fabric-workspace/
  01-setup-order-risk.Notebook/     # Source for data and semantic-model setup
  Order Risk.Report/                # Exported report definition
  Order Risk.SemanticModel/         # Exported semantic-model definition
  OrderRisk.Lakehouse/              # Exported lakehouse definition
order-risk/
  packages/frontend/                # React and Vite application
  packages/data/                    # App database entities and data service
  packages/shared/                  # Shared TypeScript contracts
  rayfin/rayfin.yml                 # Rayfin services and Fabric connector
  scripts/                          # Template, build, and validation tools
scripts/
  deploy_workspace.py               # Deploy fabric-workspace items
  export_workspace.py               # Export workspace items
pyproject.toml                      # Python environment for Fabric scripts
uv.lock
```

## Prerequisites

- A Microsoft Fabric workspace on Fabric capacity
- A workspace role of Contributor, Member, or Admin
- A lakehouse named `OrderRisk`
- The tenant settings required for Fabric Apps and Semantic Model Execute Queries
- Node.js 22.13 or later
- Visual Studio Code
- GitHub Copilot with agent mode
- Python 3.12 or later
- [`uv`](https://docs.astral.sh/uv/) for the deployment scripts

To show app actions to another user, create or select a test user who is not a workspace member and give that user app access plus Read access to the semantic model.

## 1. Set up the Fabric workspace

Create a lakehouse named `OrderRisk` in the target Fabric workspace.

Create a notebook in that workspace and use [`fabric-workspace/01-setup-order-risk.Notebook/notebook-content.py`](fabric-workspace/01-setup-order-risk.Notebook/notebook-content.py) as its source. Attach `OrderRisk`, and run all cells.

The notebook:

- Creates the fictional order, customer, product, and date tables.
- Creates the `Order Risk` semantic model.
- Adds the `At Risk Orders`, `At Risk Value`, `Priority At Risk`, and supporting measures.
- Prints the answer key and validates the model.

The notebook also contains a reset section that removes app items from the demo. Review it before running and leave its confirmation flag disabled unless you intend to reset.

## 2. Create or refresh the report

Open the `Order Risk` semantic model and create a one-page report named `Order Risk`.

Add:

- A card for `At Risk Orders`
- A card for `At Risk Value`
- A card for `Priority At Risk`
- A bar chart of `At Risk Orders` by `risk_reason`
- A table for at-risk orders containing order ID, customer, priority, promised date, days to promise, risk reason, warehouse, and order value

Verify the headline values before continuing.

## 3. Run the app locally

From the app project:

```powershell
cd order-risk
npm install
npx rayfin login
npm run dev
```

Rayfin uses [`rayfin/rayfin.yml`](order-risk/rayfin/rayfin.yml) for authentication, app database services, static hosting, and the Fabric semantic-model connector.

Root commands:

```powershell
npm run dev
npm run build
npm run typecheck
npm run lint
npm test
npm run test:template
npm run rayfin:up
```

## 4. Deploy the Fabric item definitions

The Python scripts use OAuth and deploy or export the contents of `fabric-workspace`.

Create a repository-root `.env` file with one workspace target:

```text
WORKSPACE_NAME=Your Fabric workspace name
# or
WORKSPACE_ID=Your Fabric workspace ID
```

Install the Python environment and deploy:

```powershell
uv sync
uv run python scripts/deploy_workspace.py
```

To export existing Fabric items into `fabric-workspace`:

```powershell
uv run python scripts/export_workspace.py
```

Do not commit `.env`. It is excluded by `.gitignore`.

## App behavior

The app reads order, customer, product, and measure data from the semantic model. It does not update the model.

Team actions are stored in an app-owned `OrderAction` entity. An action can be a claim, escalation, note, or resolution and includes the owner, status, note, and signed-in user's ID.

The app database schema can be applied with:

```powershell
cd order-risk
npx rayfin up db apply
```

Review the target and proposed schema before applying it. Do not use `--force` for a schema change unless you explicitly accept the possible data loss.

## Deploy and share the app

Deploy the app from `order-risk`:

```powershell
npm run rayfin:up
npx rayfin up status
```

Use the URLs returned by Rayfin to open the app and locate the app item in the Fabric workspace.

Then:

1. Share the app item with the intended team or security group.
2. Give those users Read access to the `Order Risk` semantic model.
3. Confirm that app access and semantic-model access are separate.
4. Open the app as a test user and verify that actions are persisted and visible to other authorized users.

## Reset

Before a repeat run:

1. Run the reset section of the setup notebook.
2. Remove or rename any app item created during the previous run.
3. Delete or rename the local app project folder if you created a separate one.

Removing an app item can remove its app database and saved actions. It does not intentionally alter the lakehouse, semantic model, or report.

## Validation

After setup and deployment, verify:

- The lakehouse contains the order, customer, product, and date data.
- The semantic model exposes the expected at-risk measures.
- The report shows 48 at-risk orders and $677,770 at-risk value.
- The app shows the same values from the semantic model.
- An action is saved after refresh.
- The action remains separate from semantic-model data.
- A test user can open the app and read the model.
