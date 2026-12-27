# Photography studio: frontend

React (Vite) website, client galleries and admin page.
It needs the [backend](https://github.com/surajn77/sushantPhotoBackend) running.

## Start

1. `npm install`
2. Copy `.env.example` to `.env`
3. `npm run dev`, then open http://localhost:5173 (admin: `/admin`)

## Build

`npm run build` creates `dist/`. The live API address is in `.env.production`.
`public/.htaccess` opens every page address with the app on Apache and LiteSpeed hosting.

## Links for ads

`/?package=wedding-day&utm_source=instagram&utm_campaign=diwali#enquiry` selects a package in the enquiry form
and shows the source of the enquiry in admin.
