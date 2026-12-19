# KubeDeploy Open-Source Documentation & GitHub Portal

This standalone static site (`landing/`) is a **tool-provider showcase and documentation portal** for KubeDeploy. It has **no dependency on or connection to any deployed KubeDeploy runtime**—you can deploy only this folder publicly (e.g., GitHub Pages, Cloudflare Pages, Vercel, or Netlify) while users self-host the platform itself from GitHub.

## Files

- `site.config.js`: Central configuration for GitHub links, repository tree navigation, interactive documentation guides, showcase tabs, tech stack cards, and maintainer links.
- `index.html`: Zero-build Monument Obsidian & Ember documentation & GitHub portal.
- `styles.css`: Responsive dark obsidian & burnt-ember stylesheet with light-mode toggle.
- `app.js`: Hydrates `site.config.js`, powers the interactive Capabilities Showcase and Documentation Explorer, and fetches public GitHub stars/forks/issues when online.

## Local Preview

```bash
python -m http.server 3000 --directory landing
```

Then open **http://localhost:3000**.

## Deploy Only This Landing Page (GitHub Pages)

1. Edit `landing/site.config.js` to adjust links, contributor handles, or docs guides.
2. Push the repository and publish the `landing/` folder via GitHub Pages (or deploy `landing/` directly to Vercel / Netlify / Cloudflare Pages).
