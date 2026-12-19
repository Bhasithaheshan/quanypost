# Quant Post — AI Tools & AI News Automated Blog Publishing Studio

A dedicated, standalone Next.js dashboard for researching, writing, illustrating, previewing, and publishing **AI Tools** and **AI news** articles to your existing **Quant Post** Blogger website.

> **Strict Isolation Guarantee:** This system operates completely independently of your existing **AlphaPost.io** AI News automation. Every post created here is published **only after your explicit approval** and always includes the mandatory **`AI Tools`** Blogger label.

---

## Features

- **3-Input Workflow:** Enter only the **AI Tool Name**, your **YouTube Video URL**, and optional **Additional Instructions**.
- **7-Stage Live Streaming Pipeline:**
  1. Researching verified tool facts via Google Gemini + Google Search Grounding
  2. Writing an original US/UK English editorial article
  3. Generating SEO metadata, URL slug, keywords, and `AI Tools` Blogger labels
  4. Generating a bespoke 16:9 editorial featured image via Gemini Image Generation
  5. Uploading the image to **Cloudinary** for a permanent public HTTPS URL
  6. Embedding your exact YouTube video into responsive Blogger-ready HTML
  7. Saving the draft for review and explicit publish approval
- **Human-in-the-Loop Approval:** Preview rendered HTML, embedded YouTube video, featured image, SEO metadata, and labels. Regenerate article, regenerate image, edit content inline, save as Blogger draft, or approve & publish live.
- **Security & Reliability:** Private password login with HMAC-SHA256 signed `httpOnly` cookies, input & YouTube URL validation, duplicate detection, retry support, and Article History.

---

## Setup Guide

### 1. Install Dependencies

```bash
npm install
cp .env.example .env.local
```

### 2. Google Gemini API Key(s) — Automatic Failover Supported

1. Go to [Google AI Studio](https://aistudio.google.com/apikey) and create one or more API keys.
2. Add a single key or multiple failover keys to `.env.local` (when one key reaches its quota/rate limit, the system automatically shifts to the next key):
   ```env
   GEMINI_API_KEY=your-primary-gemini-api-key
   # Option A: Comma-separated list of additional keys
   GEMINI_API_KEYS=key2,key3,key4
   # Option B: Numbered keys
   # GEMINI_API_KEY_2=your-second-gemini-api-key
   # GEMINI_API_KEY_3=your-third-gemini-api-key
   ```

### 3. Cloudinary Image Hosting

1. Create a free account at [Cloudinary](https://cloudinary.com/).
2. Copy your **Cloud Name**, **API Key**, and **API Secret** from the Programmable Media Dashboard.
3. Add them to `.env.local`:
   ```env
   CLOUDINARY_CLOUD_NAME=your-cloud-name
   CLOUDINARY_API_KEY=your-api-key
   CLOUDINARY_API_SECRET=your-api-secret
   ```

### 4. Google OAuth 2.0 & Blogger API v3 (Existing Quant Post Blog)

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create/select a project.
2. Go to **APIs & Services → Library** and enable **Blogger API v3**.
3. Go to **APIs & Services → OAuth consent screen**:
   - Choose **External**, fill in app name (`Quant Post Studio`), and add your Google account email under **Test users** (if the app stays in Testing mode).
4. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**
   - Authorized redirect URIs:
     - `http://localhost:3000/api/auth/google/callback`
     - `https://YOUR-VERCEL-DOMAIN.vercel.app/api/auth/google/callback`
5. Find your existing **Quant Post** `BLOGGER_BLOG_ID` by opening your Blogger dashboard — it is the numeric ID in the URL (`https://www.blogger.com/blog/posts/YOUR_BLOG_ID`).
6. Add `BLOGGER_BLOG_ID`, `GOOGLE_CLIENT_ID`, and `GOOGLE_CLIENT_SECRET` to `.env.local`.
7. Start the app (`npm run dev`), sign in, and click **Connect Blogger** in the top bar. After authorizing, copy the displayed `GOOGLE_REFRESH_TOKEN` into `.env.local` and your Vercel Environment Variables.

### 5. Dashboard Security & Persistent Storage (Upstash Redis)

1. Set a strong private dashboard password and session secret:
   ```env
   DASHBOARD_PASSWORD=your-strong-password
   SESSION_SECRET=a-long-random-secret-string
   ```
2. Locally, article drafts and history save automatically to `.data/articles.json`.
3. For **Vercel production**, provision a free **Upstash Redis** database (via Vercel Marketplace or [Upstash Console](https://console.upstash.com/)) and set:
   ```env
   UPSTASH_REDIS_REST_URL=https://...upstash.io
   UPSTASH_REDIS_REST_TOKEN=...
   ```

---

## Running Locally & Deploying to Vercel

```bash
npm run dev
```

To deploy to Vercel:
1. Push this repository to GitHub (or deploy directly with `vercel`).
2. Add all environment variables from `.env.example` in **Vercel Project → Settings → Environment Variables**.
3. Update Google Cloud Console Authorized Redirect URIs to include `https://YOUR-VERCEL-DOMAIN.vercel.app/api/auth/google/callback`.
4. Deploy (`vercel --prod` or via GitHub integration).
