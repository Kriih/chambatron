/**
 * Pruebas unitarias para la lógica pura de dominio en js/config.js, js/utils.js y js/offers.js.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";

const ROOT = path.resolve(import.meta.dirname, "..");

function loadChambatronDomain() {
  const sandbox = {
    URL,
    Date,
    console,
    globalThis : {},
  };
  sandbox.globalThis = sandbox;
  const context = vm.createContext(sandbox);

  for (const relPath of ["js/config.js", "js/utils.js", "js/offers.js"]) {
    const code = fs.readFileSync(path.join(ROOT, relPath), "utf-8");
    vm.runInContext(code, context, { filename: relPath });
  }

  return sandbox.Chambatron;
}

const { offers, utils } = loadChambatronDomain();

test("utils.esc escapes HTML special characters", () => {
  assert.equal(utils.esc(`<a href="x">'&'</a>`), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
});

test("utils.safeUrl allows http/https and rejects javascript:", () => {
  assert.equal(utils.safeUrl("https://example.com/job"), "https://example.com/job");
  assert.equal(utils.safeUrl("javascript:alert(1)"), "#");
  assert.equal(utils.safeUrl("not a url"), "#");
});

test("offers.salaryClpApprox converts monthly and annual USD/EUR to CLP", () => {
  assert.equal(
    offers.salaryClpApprox({ rango_salarial: { max: 2000, moneda: "USD", periodo: "mensual" } }),
    1900000
  );
  assert.equal(
    offers.salaryClpApprox({ rango_salarial: { max: 24000, moneda: "USD", periodo: "anual" } }),
    1900000
  );
  assert.equal(
    offers.salaryClpApprox({ rango_salarial: { min: 1000, moneda: "EUR" } }),
    1030000
  );
});

test("offers.mergeOfferLists deduplicates by id and normalized link", () => {
  const existing = [
    { id: "a", cargo: "Old", empresa: "Acme", link: "https://jobs.test/1?utm=abc" },
  ];
  const incoming = [
    { id: "b", cargo: "Updated", empresa: "Acme", link: "https://jobs.test/1#top" },
    { id: "c", cargo: "New", empresa: "Beta", link: "https://jobs.test/2" },
  ];

  const merged = offers.mergeOfferLists(existing, incoming);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, "a");
  assert.equal(merged[0].cargo, "Updated");
  assert.equal(merged[1].id, "c");
});

test("offers.buildCompaniesIndex matches normalized names and aliases", () => {
  const index = offers.buildCompaniesIndex({
    empresas : [
      { nombre: "Fintual SpA", aliases: ["Fintual Chile"], rubro: "Fintech" },
    ],
  });

  const found = offers.findCompanyReview(index, "fintual");
  assert.ok(found);
  assert.equal(found.rubro, "Fintech");
});

test("offers.filterAndSortOffers filters by query, status, salary and sorts by salary-desc", () => {
  const sample = [
    {
      id               : "1",
      cargo            : "Backend Python Dev",
      empresa          : "Alpha",
      tipo_oportunidad : "Trabajo",
      jornada          : "Tiempo completo",
      modalidad        : "Remoto",
      seniority        : "Junior",
      estado_academico : "Titulado",
      idioma_requerido : "Inglés técnico",
      fuente           : "LinkedIn",
      rango_salarial   : { max: 1200000, moneda: "CLP" },
      tags             : ["Python"],
    },
    {
      id               : "2",
      cargo            : "Backend Go Dev",
      empresa          : "Beta",
      tipo_oportunidad : "Trabajo",
      jornada          : "Tiempo completo",
      modalidad        : "Remoto",
      seniority        : "Junior",
      estado_academico : "Titulado",
      idioma_requerido : "Inglés intermedio",
      fuente           : "LinkedIn",
      rango_salarial   : { max: 1800000, moneda: "CLP" },
      tags             : ["Go"],
    },
  ];

  const filters = {
    query           : "backend",
    tipo            : "Trabajo",
    jornada         : "",
    modalidad       : "Remoto",
    seniority       : ["Junior"],
    estadoAcademico : [],
    idioma          : ["Inglés"],
    fuente          : "",
    estado          : "Guardada",
    minSalary       : 1000000,
    tag             : "",
    sort            : "salary-desc",
  };

  const trackingMap = {
    1 : { status: "Guardada", note: "" },
    2 : { status: "Guardada", note: "" },
  };

  const result = offers.filterAndSortOffers(sample, filters, id => trackingMap[id]);
  assert.deepEqual(result.map(o => o.id), ["2", "1"]);
});

test("offers.parseJsonOffers validates required fields and normalizes defaults", () => {
  const parsed = offers.parseJsonOffers(
    JSON.stringify({ ofertas: [{ cargo: "QA Engineer", empresa: "Globant" }] })
  );
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].modalidad, "Remoto");
  assert.deepEqual([...parsed[0].tags], []);

  assert.throws(() => offers.parseJsonOffers(JSON.stringify({ ofertas: [{ empresa: "Solo" }] })));
});

test("offers.computeOffersSignature and isOnlyMockOffers detect external vs mock lists", () => {
  const mocks = [{ id: "job-001" }, { id: "job-002" }];
  const reals = [{ id: "real-1" }, { id: "real-2" }];

  assert.equal(offers.isOnlyMockOffers(mocks, mocks), true);
  assert.equal(offers.isOnlyMockOffers(reals, mocks), false);
  assert.equal(offers.isOnlyMockOffers([], mocks), false);

  assert.equal(offers.computeOffersSignature([]), "empty");
  assert.notEqual(offers.computeOffersSignature(mocks), offers.computeOffersSignature(reals));
});
