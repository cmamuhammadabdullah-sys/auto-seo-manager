# Sovereign Migration Guide (Move to Any Pakistani VPS / Self-Hosted Cloud)

This platform uses 100% open standards (Next.js + PostgreSQL/pgvector + Apache 2.0 Inngest + Portable JS Worker).

## 30-Minute Migration Steps
1. Provision any Ubuntu VPS (local Pakistani data center, Nayatel/PTCL cloud, or Hetzner).
2. Install PostgreSQL 16 + pgvector extension and restore with pg_dump/pg_restore (or use the /owner JSON backup).
3. Run Inngest self-hosted server via Docker: docker run -p 8288:8288 inngest/inngest inngest start
4. Build and run this app via Docker: docker build -t autoseo . && docker run -p 3000:3000 --env-file .env autoseo
5. Keep your CREDENTIAL_MASTER_KEY_V1 identical so all encrypted client tokens decrypt seamlessly.
