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
      modalidad        : "Híbrido",
      seniority        : "Junior",
      estado_academico : "Titulado",
      idioma_requerido : "Inglés intermedio",
      fuente           : "LinkedIn",
      rango_salarial   : { max: 1800000, moneda: "CLP" },
      tags             : ["Go"],
    },
    {
      id               : "3",
      cargo            : "Backend Java Dev",
      empresa          : "Gamma",
      tipo_oportunidad : "Trabajo",
      jornada          : "Tiempo completo",
      modalidad        : "Presencial",
      seniority        : "Junior",
      estado_academico : "Titulado",
      idioma_requerido : "Inglés intermedio",
      fuente           : "LinkedIn",
      rango_salarial   : { max: 2000000, moneda: "CLP" },
      tags             : ["Java"],
    },
  ];

  const filters = {
    query           : "backend",
    tipo            : "Trabajo",
    jornada         : "",
    modalidad       : ["Remoto", "Híbrido"],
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
    3 : { status: "Guardada", note: "" },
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

test("v2 helpers format Spanish lists, closing countdowns, active filter counts and JSON highlights", () => {
  assert.equal(utils.listJoinEs(["sueldo"]), "sueldo");
  assert.equal(utils.listJoinEs(["sueldo", "enlace"]), "sueldo y enlace");
  assert.equal(utils.listJoinEs(["sueldo", "duración", "enlace"]), "sueldo, duración y enlace");

  const highlighted = utils.highlightJsonHtml({ ok: true, count: 3, label: "hola" });
  assert.match(highlighted, /class="j-k"/);
  assert.match(highlighted, /class="j-l"/);
  assert.match(highlighted, /class="j-n"/);
  assert.match(highlighted, /class="j-s"/);

  const now = new Date(2026, 10, 25, 12, 0, 0).getTime();
  assert.deepEqual({ ...offers.getClosingInfo({ fecha_cierre: "2026-11-25" }, now) }, {
    text : "Cierra hoy",
    cls  : "soon",
  });
  assert.deepEqual({ ...offers.getClosingInfo({ fecha_cierre: "2026-11-28" }, now) }, {
    text : "Cierra en 3 días",
    cls  : "soon",
  });
  assert.equal(offers.getClosingInfo({ fecha_cierre: "" }, now).text, "Sin fecha de cierre");

  assert.equal(
    offers.getActiveFilterCount({
      query           : "python",
      tipo            : "Trabajo",
      jornada         : "",
      modalidad       : ["Remoto", "Híbrido"],
      seniority       : ["Junior", "Práctica"],
      estadoAcademico : [],
      idioma          : ["Inglés"],
      fuente          : "",
      minSalary       : 400000,
      tag             : "SQL",
    }),
    9
  );
});

test("default view hides Postulada offers while keeping them in Postulada tab and counts", () => {
  const sample = [
    { id: "a", cargo: "Dev 1", empresa: "Co1", fecha_creacion: "2026-12-10" },
    { id: "b", cargo: "Dev 2", empresa: "Co2", fecha_creacion: "2026-12-11" },
    { id: "c", cargo: "Dev 3", empresa: "Co3", fecha_creacion: "2026-12-12" },
  ];
  const trackingMap = {
    a : { status: "Nueva",     note: "" },
    b : { status: "Guardada",  note: "" },
    c : { status: "Postulada", note: "" },
  };
  const baseFilters = {
    query           : "",
    tipo            : "",
    jornada         : "",
    modalidad       : [],
    seniority       : [],
    estadoAcademico : [],
    idioma          : [],
    fuente          : "",
    estado          : "",
    minSalary       : 0,
    tag             : "",
    sort            : "recent",
  };
  const getTr = id => trackingMap[id];

  const mainView = offers.filterAndSortOffers(sample, baseFilters, getTr);
  assert.deepEqual(mainView.map(o => o.id), ["b", "a"]);

  const sentTab = offers.filterAndSortOffers(sample, { ...baseFilters, estado: "Postulada" }, getTr);
  assert.deepEqual(sentTab.map(o => o.id), ["c"]);

  const allForCounts = offers.filterAndSortOffers(sample, { ...baseFilters, includeSent: true }, getTr);
  const counts       = offers.countOffersByStatus(allForCounts, getTr);
  assert.equal(counts[""], 2);
  assert.equal(counts.Postulada, 1);
  assert.equal(counts.Guardada, 1);
  assert.equal(counts.Nueva, 1);
});
