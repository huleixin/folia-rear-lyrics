#!/usr/bin/env python3
# Public endpoints only. This sends no authorization data, records no response bodies,
# and does not assert that anonymous protected-package refusals constitute paid downloads.
import argparse, concurrent.futures, json, pathlib, time, urllib.parse, requests
parser=argparse.ArgumentParser()
parser.add_argument("--phase",choices=["baseline","published"],default="baseline")
parser.add_argument("--out",required=True)
args=parser.parse_args()
PUBLIC_API="https://api.globalping.io/v1/measurements"
ASNS=[4134,4837,9808]
rows=[]
def add(name, url, expected, method="GET"):
    u=urllib.parse.urlsplit(url)
    assert u.scheme=="https" and u.hostname in {"feedback.20262000.xyz","tingyu-feedback-api.2473297053.workers.dev","cnb.cool"} and not u.username and not u.query and not u.fragment
    rows.append((name,u.hostname,u.path,expected,method))
version="1.2.38" if args.phase=="baseline" else "1.2.39"
route="stable-v3" if args.phase=="baseline" else "stable-v4"
add("catalog-main","https://feedback.20262000.xyz/api/stage-workshop/"+route+"/catalog",[200])
add("catalog-backup","https://tingyu-feedback-api.2473297053.workers.dev/api/stage-workshop/"+route+"/catalog",[200])
add("theme-history","https://cnb.cool/tingyu-2026/releases/-/git/raw/main/themes/history/stable/"+version+".json",[200])
# Public downloads use HEAD to avoid large multi-carrier transfer costs; a separate full
# anonymous hash check must verify actual bytes before release.
add("theme-package-head","https://cnb.cool/tingyu-2026/releases/-/releases/download/theme-v"+version+"/tingyu-theme-"+version+".zip",[200,206,301,302,303,307,308],"HEAD")
add("theme-source-head","https://cnb.cool/tingyu-2026/releases/-/releases/download/theme-v"+version+"/tingyu-theme-"+version+"-corresponding-source.zip",[200,206,301,302,303,307,308],"HEAD")
if args.phase=="published":
    add("new-pro-package-anonymous-denial","https://feedback.20262000.xyz/api/stage-workshop/stable-v4/packages/ext%3Atingyu.letterpress/1",[403])
    add("old-route-fourth-unavailable","https://feedback.20262000.xyz/api/stage-workshop/stable-v3/packages/ext%3Atingyu.letterpress/1",[404])
def probe(spec):
    name,host,path,expected,method=spec
    body={"type":"http","target":host,"locations":[{"country":"CN","asn":n,"limit":2} for n in ASNS],"measurementOptions":{"protocol":"HTTPS","request":{"method":method,"path":path}}}
    r=requests.post(PUBLIC_API,json=body,timeout=15);r.raise_for_status();mid=r.json()["id"]
    result={}
    for _ in range(30):
        result=requests.get(PUBLIC_API+"/"+mid,timeout=15).json()
        if result.get("status")=="finished":break
        time.sleep(2)
    probes=[]
    for row in result.get("results",[]):
        p=row.get("probe",{});q=row.get("result",{})
        probes.append({"asn":p.get("asn"),"city":p.get("city"),"country":p.get("country"),"status":q.get("statusCode") or q.get("httpStatusCode"),"probeStatus":q.get("status"),"timings":q.get("timings")})
    return {"name":name,"host":host,"path":path,"method":method,"expectedStatuses":expected,"measurementId":mid,"probes":probes,"allThreeCarriersReachable":all(any(p["country"]=="CN" and p["asn"]==a and p["status"] in expected for p in probes) for a in ASNS)}
with concurrent.futures.ThreadPoolExecutor(max_workers=3) as ex:
    results=[]
    for spec,f in zip(rows,[ex.submit(probe,spec) for spec in rows]):
        try:results.append(f.result())
        except Exception as e:results.append({"name":spec[0],"host":spec[1],"error":type(e).__name__,"allThreeCarriersReachable":False})
out={"phase":args.phase,"anonymousProtectedDownloadOnlyVerifiesDenial":True,"publicAssetHeadOnlyVerifiesReachability":True,"productionPaidDownloadVerified":False,"results":results}
pathlib.Path(args.out).write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding="utf-8")
for r in results:
    print(r["name"],"3 carrier reachable" if r["allThreeCarriersReachable"] else "not fully verified")
