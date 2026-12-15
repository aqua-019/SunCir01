# check=skip=InvalidDefaultArgInFrom
# The machine the screenshots are made and compared on (step 22), locally and on CI: Playwright's own image for the
# version in package.json (scripts/in-image.mjs passes it as BASE), with two things added:
#   - psql. The tests run their SQL with scripts/sql.mjs, which on the host goes through `docker exec` into the stack's
#     database container; inside this image there is no docker, so it uses psql with SC_TEST_DB_URL (the stack's
#     database on localhost).
#   - DejaVu, the font Ubuntu draws a character with when the page's own fonts lack it (the arrows → and ← and the
#     tick ✓ in the portal and the forms). The screenshots were made on GitHub's Ubuntu runner, which has it; without
#     it the image falls back to another font, and those characters, and the words after them, come out differently.
# Nothing else that draws a page (the browsers, their libraries, the other fonts) is added or changed.
ARG BASE
FROM ${BASE}
RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql-client fonts-dejavu-core \
 && rm -rf /var/lib/apt/lists/*
