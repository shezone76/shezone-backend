const BASE_URL = "https://shezone-backend-production-64189874.up.railway.app";

const CONCURRENT_USERS = 150;
const TEST_DURATION_SECONDS = 30;

const API_ENDPOINTS = [
  { name: "Products", path: "/api/v1/product/get" },
  { name: "Categories", path: "/api/v1/category/all" },
  { name: "Banners", path: "/api/v1/banners/get" },
  { name: "Announcement Bar", path: "/api/v1/announcementbar/get" },
];

const sleep = (ms) =>
  new Promise(resolve => setTimeout(resolve, ms));

const results = {};

API_ENDPOINTS.forEach(api => {
  results[api.name] = {
    total: 0,
    successful: 0,
    failed: 0,
    durations: [],
  };
});

async function checkAPI(api) {
  const result = results[api.name];
  const start = Date.now();

  try {
    const response = await fetch(`${BASE_URL}${api.path}`);
    const duration = Date.now() - start;

    result.total++;
    result.durations.push(duration);

    if (response.status === 200) {
      result.successful++;
    } else {
      result.failed++;

      console.log(
        `FAILED: ${api.name} | ${response.status}`
      );
    }

    await response.body?.cancel();
  } catch (error) {
    result.total++;
    result.failed++;

    console.log(`ERROR: ${api.name} | ${error.message}`);
  }
}

async function virtualUser(endTime) {
  while (Date.now() < endTime) {
    // Each virtual user visits all public endpoints.
    for (const api of API_ENDPOINTS) {
      if (Date.now() >= endTime) break;
      await checkAPI(api);
    }

    await sleep(1000);
  }
}

async function main() {
  console.log(`Starting ${CONCURRENT_USERS} virtual users...`);
  console.log(`Testing ${API_ENDPOINTS.length} APIs...`);

  const endTime =
    Date.now() + TEST_DURATION_SECONDS * 1000;

  const users = Array.from(
    { length: CONCURRENT_USERS },
    () => virtualUser(endTime)
  );

  await Promise.all(users);

  console.log("\n========== API LOAD TEST RESULTS ==========");

  for (const api of API_ENDPOINTS) {
    const r = results[api.name];
    const sorted = [...r.durations].sort((a, b) => a - b);

    const average = sorted.length
      ? sorted.reduce((a, b) => a + b, 0) / sorted.length
      : 0;

    const p95 = sorted.length
      ? sorted[Math.ceil(sorted.length * 0.95) - 1]
      : 0;

    console.log(`\n${api.name}`);
    console.log(`Total: ${r.total}`);
    console.log(`Successful: ${r.successful}`);
    console.log(`Failed: ${r.failed}`);
    console.log(`Average: ${Math.round(average)} ms`);
    console.log(`P95: ${p95} ms`);
  }

  console.log("\n===========================================");
}

main();
