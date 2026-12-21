import os, base64, json, subprocess, sys
root, url = sys.argv[1], sys.argv[2]
items=[]
for d,_,fs in os.walk(root):
  for f in fs:
    p=os.path.join(d,f); k=os.path.relpath(p,root).replace(os.sep,'/')
    items.append({"key":k,"value":base64.b64encode(open(p,'rb').read()).decode(),"base64":True})
batches=[[]]; size=0
for it in items:
  if size+len(it["value"])>20_000_000: batches.append([]); size=0
  batches[-1].append(it); size+=len(it["value"])
for i,b in enumerate(batches):
  fn=f'batch{i}.json'; json.dump(b,open(fn,'w'))
  r=subprocess.run(['curl','-s','-X','PUT',url,'-H','Content-Type: application/json','--data-binary','@'+fn],capture_output=True,text=True)
  print(i,len(b),r.stdout[:200])
