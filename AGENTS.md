# Local preview

After each site update, leave BizMind running locally. Reuse healthy servers and restart affected services when needed. Run Flask on 127.0.0.1:5000 and Vite on localhost:3017. If a port is occupied by another project, use a free port and adjust the Vite proxy if needed. Verify the BizMind homepage and the proxied /api/health endpoint, then include the working local URL in the reply.
