# LMS web image for the shared production host (ECR workeasy360/lms/web). It uses the same recipe and the same base
# as the first release (9fd7d6b), plus a no-cache header (see below):
#   - the static app is served by unprivileged nginx on port 8080;
#   - unknown paths fall back to index.html (single-page app);
#   - /healthz answers "ok".
# Build it with tools/deploy/images/build-images.sh. Its build context holds frontend/: index.html and src/ from the
# release commit, with the API base set to /api.
FROM nginxinc/nginx-unprivileged:1.30.6-alpine@sha256:f5116ed4606f3eb015dd4a8e28cb9b351476dc0ad4bc6e9f93b19cec130cdf03
USER root
COPY --chown=nginx:nginx frontend/ /usr/share/nginx/html/
# Builds from Windows mark every file executable; keep the modes of a Linux build (files 644, folders 755).
RUN find /usr/share/nginx/html/index.html /usr/share/nginx/html/src -type f -exec chmod 644 {} + \
 && find /usr/share/nginx/html/src -type d -exec chmod 755 {} +
# Every file is revalidated on each use (a cheap 304 when unchanged, thanks to ETag). Browsers and Cloudflare then
# pick up a new release at once, instead of mixing cached old files with new ones for hours.
# WorkEasy360's automatic sign-in setup (ADR-074) fetches /.well-known/workeasy360-sso from the application's own
# origin. The gateway sends everything outside /api/ to this container, so that one path is passed on to the api
# container (compose service "api"). The name is resolved through Docker's DNS when a request arrives, so nginx starts
# even while the api is down.
RUN printf 'server {\n  listen 8080;\n  server_tokens off;\n  root /usr/share/nginx/html;\n  location / { add_header Cache-Control "no-cache" always; try_files $uri $uri/ /index.html; }\n  location = /healthz { access_log off; return 200 "ok"; }\n  location = /.well-known/workeasy360-sso { resolver 127.0.0.11 valid=30s ipv6=off; set $lms_api http://api:8080; proxy_pass $lms_api; proxy_set_header Host $host; }\n}\n' > /etc/nginx/conf.d/default.conf
USER nginx
EXPOSE 8080
