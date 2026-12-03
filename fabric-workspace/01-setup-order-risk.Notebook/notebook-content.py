# Fabric notebook source

# METADATA ********************

# META {
# META   "kernel_info": {
# META     "name": "synapse_pyspark"
# META   },
# META   "dependencies": {
# META     "lakehouse": {
# META       "default_lakehouse": "385587fd-c6aa-4d69-a697-517e50b86260",
# META       "default_lakehouse_name": "OrderRisk",
# META       "default_lakehouse_workspace_id": "d257b49e-211f-4036-ae4b-71c28af07a88",
# META       "known_lakehouses": [
# META         {
# META           "id": "385587fd-c6aa-4d69-a697-517e50b86260"
# META         }
# META       ]
# META     }
# META   }
# META }

# MARKDOWN ********************

# # From Insight to Action: demo setup (Order Risk)
# **AI @Work · Let's Build Something** builds everything Act 1 starts from: a lakehouse with fictional order data, and a published semantic model that the app connects to.
# 
# **Before you run this notebook**
# 1. Use a workspace on **Fabric capacity** (a trial works for rehearsal). This is the same workspace your app will deploy to.
# 2. Create a lakehouse named **`OrderRisk`** and attach it to this notebook as the default lakehouse.
# 3. Select **Run all**. It takes about five minutes.
# 
# **What it creates** (all data is fictional)
# 
# | Item | What it holds |
# |---|---|
# | `orders` table | 2,600 orders from September to December 2026, with promised dates, status, priority, warehouse, carrier and a risk flag |
# | `customers` table | 120 fictional customers with segment, region and account manager |
# | `products` table | 22 office tech products in 5 categories |
# | `dates` table | A date table for the model |
# | `Order Risk` semantic model | Direct Lake model with relationships and 8 measures, ready for Acts 1 and 2 |
# 
# **"Today" is fixed at December 1, 2026.** An order is *at risk* if it hasn't shipped and is due within 3 days (or is already late), or if it shipped but is past its promised date. Because the date is fixed, **every presenter sees the same numbers**, whatever day they present. The answer key in section 5 is what a correct app shows.
# 
# This uses semantic link and the open-source semantic-link-labs library. Run it once in your dry run: library versions change, and you want to know before you're live.


# CELL ********************

%pip install -q semantic-link-labs

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## 1. Settings
# Keep these names exactly as written. The runbook, the prompts and the reset step all use them.

# CELL ********************

LAKEHOUSE = "OrderRisk"
MODEL = "Order Risk"
TABLES = ["orders", "customers", "products", "dates"]

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## 2. Generate the data
# Nothing to change here.

# CELL ********************

# Order Risk demo data generator (shared by the notebook and local tests)
import numpy as np, pandas as pd, datetime as dt

SEED = 2026
AS_OF = dt.date(2026, 12, 1)          # the fixed "today" for the demo, so every presenter sees the same numbers
START = dt.date(2026, 9, 1)

def build():
    rng = np.random.default_rng(SEED)

    # ---- customers ----
    names = ["Contoso","Fabrikam","Northwind Traders","Adventure Works","Tailspin Toys","Wide World Importers","Litware","Proseware",
             "Alpine Ski House","Coho Winery","Woodgrove Bank","Lucerne Publishing","Margie's Travel","Trey Research","Fourth Coffee",
             "Blue Yonder Airlines","Graphic Design Institute","Humongous Insurance","City Power & Light","Wingtip Toys","Relecloud",
             "Lamna Healthcare","VanArsdel","Datum Corporation","Consolidated Messenger","Southridge Video","School of Fine Art",
             "Bellows College","Munson's Pickles","Nod Publishers"]
    suffix = ["", " Retail", " Labs", " Group", " Logistics", " Partners"]
    nc = 120
    cust_names = [f"{names[i % len(names)]}{suffix[(i // len(names)) % len(suffix)]}" for i in range(nc)]
    managers = ["Ana Silva","Diego Moreno","Grace Kim","Hiro Tanaka","Isabel Costa","Jonas Muller","Maya Patel","Omar Haddad"]
    customers = pd.DataFrame(dict(
        customer_id=np.arange(1, nc+1),
        customer_name=cust_names,
        segment=rng.choice(["Enterprise","Mid-market","Small business"], nc, p=[0.25,0.40,0.35]),
        region=rng.choice(["North America","Latin America","Europe","Asia Pacific"], nc, p=[0.40,0.25,0.22,0.13]),
        account_manager=rng.choice(managers, nc)))

    # ---- products ----
    cats = {"Laptops":["Surface-style Laptop 13","Ultrabook 15","Developer Laptop 16","Student Laptop 11"],
            "Monitors":["27in 4K Monitor","34in Ultrawide","24in Office Monitor","Portable Monitor"],
            "Accessories":["Wireless Keyboard","Ergonomic Mouse","USB-C Dock","Noise-cancelling Headset","Webcam HD","Laptop Bag"],
            "Networking":["Wi-Fi 7 Router","Mesh Kit","24-port Switch","Access Point Pro"],
            "Furniture":["Standing Desk","Task Chair","Monitor Arm","Desk Lamp"]}
    prows=[]; pid=1
    price = {"Laptops":(900,2200),"Monitors":(180,900),"Accessories":(25,250),"Networking":(120,1400),"Furniture":(60,900)}
    for c, items in cats.items():
        for it in items:
            lo,hi = price[c]
            prows.append(dict(product_id=pid, product_name=it, category=c, unit_price=float(round(rng.uniform(lo,hi),-1)))); pid+=1
    products = pd.DataFrame(prows)

    # ---- orders ----
    n = 2600
    days = (AS_OF - START).days
    # more recent orders than old ones (busy season)
    od = [START + dt.timedelta(days=int(x)) for x in np.sort((rng.beta(1.6,1.0,n)*days).astype(int))]
    cust = rng.integers(1, nc+1, n)
    seg = customers.set_index("customer_id").loc[cust, "segment"].values
    prod = rng.integers(1, len(products)+1, n)
    qty = np.where(seg=="Enterprise", rng.integers(5,60,n), np.where(seg=="Mid-market", rng.integers(2,25,n), rng.integers(1,8,n)))
    unit = products.set_index("product_id").loc[prod, "unit_price"].values
    value = np.round(qty*unit, 2)
    priority = np.where((seg=="Enterprise") | (value>20000), rng.random(n)<0.55, rng.random(n)<0.12)
    warehouse = rng.choice(["Seattle","Dallas","Monterrey","São Paulo","Rotterdam"], n, p=[0.28,0.27,0.15,0.15,0.15])
    carrier = rng.choice(["Northwind Freight","Blue Yonder Cargo","Tailspin Express"], n, p=[0.45,0.35,0.20])
    lead = np.where(priority, rng.integers(3,7,n), rng.integers(6,15,n))
    promised = [d + dt.timedelta(days=int(l)) for d,l in zip(od, lead)]
    # shipping: most orders ship; delays more likely at some warehouses/carriers
    delay_p = 0.10 + np.where(warehouse=="Monterrey",0.10,0) + np.where(carrier=="Tailspin Express",0.08,0)
    proc = np.where(rng.random(n)<delay_p, rng.integers(4,12,n), rng.integers(1,4,n))
    ship = [d + dt.timedelta(days=int(p)) for d,p in zip(od, proc)]
    transit = rng.integers(1,6,n)
    deliver = [s + dt.timedelta(days=int(t)) for s,t in zip(ship, transit)]
    shipped = np.array([s <= AS_OF for s in ship])
    delivered = np.array([d <= AS_OF for d in deliver])
    status = np.where(delivered, "Delivered", np.where(shipped, "Shipped", "Open"))
    orders = pd.DataFrame(dict(
        order_id=[f"SO-{10001+i}" for i in range(n)], customer_id=cust, product_id=prod, order_date=od,
        promised_date=promised, quantity=qty, order_value=value, priority=np.where(priority,"Priority","Standard"),
        warehouse=warehouse, carrier=carrier, status=status,
        shipped_date=[s if sh else None for s,sh in zip(ship, shipped)],
        delivered_date=[d if dv else None for d,dv in zip(deliver, delivered)]))
    # on-time = delivered on or before the promised date (False until delivered)
    orders["on_time"] = [ (dd is not None) and (dd <= pdt) for dd,pdt in zip(orders.delivered_date, orders.promised_date)]
    # risk: open orders due within 3 days of AS_OF, or already late; plus shipped orders past promise
    dtp = np.array([(p - AS_OF).days for p in orders.promised_date])
    open_ = orders.status.values=="Open"
    in_transit_late = (orders.status.values=="Shipped") & (dtp < 0)
    at_risk = (open_ & (dtp <= 3)) | in_transit_late
    orders["days_to_promise"] = dtp
    orders["at_risk"] = at_risk
    reasons_open = ["Stock shortage","Payment hold","Address issue","Warehouse backlog"]
    r = np.full(n, None, dtype=object)
    r[open_ & at_risk] = rng.choice(reasons_open, int((open_ & at_risk).sum()), p=[0.40,0.15,0.10,0.35])
    r[in_transit_late] = "Carrier delay"
    orders["risk_reason"] = r

    dates = pd.DataFrame(dict(date=pd.date_range(START, AS_OF + dt.timedelta(days=30)).date))
    dates["year"]=[d.year for d in dates.date]; dates["month"]=[d.strftime("%b") for d in dates.date]
    dates["month_number"]=[d.month for d in dates.date]
    dates["week_start"]=[d-dt.timedelta(days=d.weekday()) for d in dates.date]
    return dict(orders=orders, customers=customers, products=products, dates=dates)

def answer_key(t):
    o,c = t["orders"], t["customers"]
    k={}
    k["orders"]=len(o); k["order_value"]=o.order_value.sum()
    op=o[o.status!="Delivered"]; k["open_orders"]=int((o.status=="Open").sum())
    ar=o[o.at_risk]; k["at_risk"]=len(ar); k["at_risk_value"]=ar.order_value.sum()
    k["priority_at_risk"]=int((ar.priority=="Priority").sum())
    k["priority_at_risk_value"]=ar[ar.priority=="Priority"].order_value.sum()
    k["late"]=int(((o.days_to_promise<0)&(o.status!="Delivered")).sum())
    dl=o[o.status=="Delivered"]; k["on_time_rate"]=dl.on_time.mean()
    k["by_reason"]=ar.groupby("risk_reason").agg(orders=("order_id","size"), value=("order_value","sum")).sort_values("orders",ascending=False)
    k["by_warehouse"]=ar.groupby("warehouse").agg(orders=("order_id","size"), value=("order_value","sum")).sort_values("orders",ascending=False)
    j=ar.merge(c,on="customer_id")
    k["by_region"]=j.groupby("region").agg(orders=("order_id","size")).sort_values("orders",ascending=False)
    k["top_priority"]=j[j.priority=="Priority"].sort_values("order_value",ascending=False)[["order_id","customer_name","order_value","promised_date","risk_reason","warehouse"]].head(5)
    return k

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

tables = build()
for name, df in tables.items():
    print(f"{name:10s} {len(df):>6,} rows")

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## 3. Write the tables to the lakehouse

# CELL ********************

from pyspark.sql import functions as F
date_cols = {"orders": ["order_date", "promised_date", "shipped_date", "delivered_date"], "dates": ["date", "week_start"]}
for name, pdf in tables.items():
    pdf = pdf.copy()
    for c in date_cols.get(name, []):
        pdf[c] = pd.to_datetime(pdf[c])
    if name == "orders":
        pdf["risk_reason"] = pdf["risk_reason"].astype("string")
    sdf = spark.createDataFrame(pdf)
    for c in date_cols.get(name, []):
        sdf = sdf.withColumn(c, F.to_date(c))
    sdf.write.mode("overwrite").option("overwriteSchema", "true").format("delta").saveAsTable(name)
    print(f"Wrote {name}")

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## 4. Create the `Order Risk` semantic model
# A Direct Lake model on the lakehouse, with relationships and measures that have plain-language descriptions. Descriptions matter: GitHub Copilot, Power BI Desktop for Apps and Fabric IQ read them to understand what each number means.

# CELL ********************

import sempy_labs as labs
from sempy_labs import directlake
from sempy_labs.tom import connect_semantic_model

directlake.generate_direct_lake_semantic_model(
    dataset=MODEL, tables=TABLES, source=LAKEHOUSE, overwrite=True, refresh=False)

M = [
 ("Orders", "COUNTROWS(orders)", "#,0", "Number of orders."),
 ("Order Value", "SUM(orders[order_value])", "$#,0", "Total value of orders, in US dollars."),
 ("Open Orders", "CALCULATE(COUNTROWS(orders), orders[status] = \"Open\")", "#,0", "Orders that haven't shipped yet."),
 ("At Risk Orders", "CALCULATE(COUNTROWS(orders), orders[at_risk] = TRUE())", "#,0", "Orders at risk of missing their promised date: not shipped and due within 3 days or already late, or shipped but past the promised date. Today is fixed at December 1, 2026."),
 ("At Risk Value", "CALCULATE([Order Value], orders[at_risk] = TRUE())", "$#,0", "Value of the orders that are at risk."),
 ("Priority At Risk", "CALCULATE([At Risk Orders], orders[priority] = \"Priority\")", "#,0", "At-risk orders that are marked Priority. Follow up on these first."),
 ("Late Orders", "CALCULATE(COUNTROWS(orders), orders[days_to_promise] < 0, orders[status] <> \"Delivered\")", "#,0", "Orders past their promised date that haven't been delivered."),
 ("On-Time Rate", "DIVIDE(CALCULATE(COUNTROWS(orders), orders[on_time] = TRUE()), CALCULATE(COUNTROWS(orders), orders[status] = \"Delivered\"))", "0.0%", "Share of delivered orders that arrived on or before the promised date."),
]
with connect_semantic_model(dataset=MODEL, readonly=False) as tom:
    tom.add_relationship(from_table="orders", from_column="customer_id", to_table="customers", to_column="customer_id", from_cardinality="Many", to_cardinality="One")
    tom.add_relationship(from_table="orders", from_column="product_id", to_table="products", to_column="product_id", from_cardinality="Many", to_cardinality="One")
    tom.add_relationship(from_table="orders", from_column="order_date", to_table="dates", to_column="date", from_cardinality="Many", to_cardinality="One")
    tom.mark_as_date_table(table_name="dates", column_name="date")
    for name, expr, fmt, desc in M:
        tom.add_measure(table_name="orders", measure_name=name, expression=expr, format_string=fmt, description=desc)
labs.refresh_semantic_model(dataset=MODEL)
print("Model ready:", MODEL)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## 5. Answer key
# Keep this open during Acts 1 and 2. These are the numbers a correct report and app show. The model check underneath should print the same numbers.

# CELL ********************

k = answer_key(tables)
print(f"Orders                 {k['orders']:,}")
print(f"Order value            ${k['order_value']:,.0f}")
print(f"Open orders            {k['open_orders']}")
print(f"At risk orders         {k['at_risk']}")
print(f"At risk value          ${k['at_risk_value']:,.0f}")
print(f"Priority at risk       {k['priority_at_risk']}  (${k['priority_at_risk_value']:,.0f})")
print(f"Late orders            {k['late']}")
print(f"On-time rate           {k['on_time_rate']:.1%}")
print("\nAT RISK BY REASON"); print(k["by_reason"])
print("\nAT RISK BY WAREHOUSE"); print(k["by_warehouse"])
print("\nAT RISK BY CUSTOMER REGION"); print(k["by_region"])
print("\nTOP 5 PRIORITY ORDERS AT RISK, BY VALUE"); print(k["top_priority"])

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

import sempy.fabric as fabric
display(fabric.evaluate_dax(MODEL, 'EVALUATE ROW("At Risk Orders", [At Risk Orders], "At Risk Value", [At Risk Value], "Priority At Risk", [Priority At Risk], "Late Orders", [Late Orders], "On-Time Rate", ROUND([On-Time Rate] * 100, 1))'))
display(fabric.evaluate_dax(MODEL, 'EVALUATE SUMMARIZECOLUMNS(orders[risk_reason], "At Risk Orders", [At Risk Orders], "At Risk Value", [At Risk Value])'))

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# MARKDOWN ********************

# ## 6. Optional: reset the demo
# Run this between rehearsals and after the session to remove the app built live, so the next run starts clean. Deleting the app item also deletes its app database, so the actions saved during the demo go with it. It only deletes items whose names are in the list below, and it never touches the lakehouse, the semantic model or the report. **Leave `CONFIRM_RESET = False` unless you mean it.**
# 
# The backup app ends in `(backup)` and isn't in the list, so it survives a reset.
# 
# The app's project folder on your PC isn't touched. Delete or rename it by hand.

# CELL ********************

CONFIRM_RESET = False
DEMO_ITEM_NAMES = ["order-desk", "Order Desk"]

import sempy.fabric as fabric
items = fabric.list_items()
hits = items[items["Display Name"].isin(DEMO_ITEM_NAMES)]
print("Items that match the reset list:")
display(hits[["Display Name", "Type"]])
if CONFIRM_RESET:
    ws = fabric.get_workspace_id()
    client = fabric.FabricRestClient()
    for _, it in hits.iterrows():
        client.delete(f"v1/workspaces/{ws}/items/{it['Id']}")
        print(f"Deleted {it['Type']}: {it['Display Name']}")
else:
    print("Reset skipped. Check the list above, then set CONFIRM_RESET = True to delete those items.")

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
