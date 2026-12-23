PSA PSGC June 2026 via @ianlabicani/geoph-lite 2.0.0, compacted to locality prefixes and names, with city labels normalized. Coordinates matched by locality from @ph-dev-utils/geo 0.1.0, with an approximate town center for Pili. Only used for location suggestions.

# MIT License

Copyright (c) 2026 IAN RAPHAEL T. LABICANI

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.


ph-geo — data attribution
=========================

The bundled coordinate dataset (data/coords.json) is derived from the GeoNames
Philippines postal-code dump:

  https://download.geonames.org/export/zip/PH.zip

GeoNames data is licensed under the Creative Commons Attribution 4.0 License
(CC BY 4.0): https://creativecommons.org/licenses/by/4.0/

  © GeoNames — https://www.geonames.org

Each city/municipality coordinate is a representative point computed as the mean
of the GeoNames postal-code points that map to that PSGC city/municipality (the
ZIP → cityMunCode join is reused from @ph-dev-utils/postal; names/provinces/
regions are joined from the PSA Q4 2024 PSGC via @ph-dev-utils/core). These are
approximate centroids for distance/proximity use — NOT official PSA centroids or
survey-grade coordinates. The transform is reproducible from scripts/build-data.mjs
over scripts/geonames-PH.txt.
