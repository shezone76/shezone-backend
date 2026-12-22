import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '30s', target: 50 },
    { duration: '1m', target: 100 },
    { duration: '1m', target: 250 },
    { duration: '2m', target: 500 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<1000'],
  },
};

const BASE_URL = 'http://localhost:8080';

export default function () {
  const health = http.get(`${BASE_URL}/health`);

  check(health, {
    'health returns 200': (r) => r.status === 200,
  });

  const products = http.get(`${BASE_URL}/api/v1/product/get`);

  check(products, {
    'products returns 200': (r) => r.status === 200,
  });

  sleep(1);
}