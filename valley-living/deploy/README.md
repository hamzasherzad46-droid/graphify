# Deploying to Cloudflare

The static export in `out/` is stored in a Workers KV namespace and served by `worker.js`, a Worker that maps clean URLs to `index.html` files, sets content types and long-caches `_next/static/`.

```sh
npm run build
# 1. Upload every file in out/ to the KV namespace (keys are paths relative to out/)
python3 deploy/kvput.py out "https://api.cloudflare.com/client/v4/accounts/$ACCOUNT_ID/storage/kv/namespaces/$KV_ID/bulk"
# 2. Upload the Worker with the KV binding (put the namespace id in metadata.json)
curl -X PUT "https://api.cloudflare.com/client/v4/accounts/$ACCOUNT_ID/workers/scripts/valley-living" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -F "metadata=@deploy/metadata.json;type=application/json" \
  -F "worker.js=@deploy/worker.js;type=application/javascript+module"
```

`kvput.py` sends requests with curl and relies on credentials being added to them; outside this environment, add `-H "Authorization: Bearer $CLOUDFLARE_API_TOKEN"` to its curl call. Files removed from `out/` are not deleted from KV.
