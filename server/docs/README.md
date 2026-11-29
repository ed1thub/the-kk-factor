
# API Documentation

The OpenAPI 3.0.3 specification is available in
[openapi.yaml](./openapi.yaml).

This specification defines the Sprint 1 API contract
for The KK Factor online news portal (T1.22).

## API coverage

- API and database health check
- User registration and login
- Logout and token refresh
- Current authenticated user
- Admin and Editor role-protected access
- News articles and categories
- Article pagination and category filtering
- Request and response schemas
- HTTP status codes and error responses
- JWT cookie-based authentication

## API environments

- Local: http://localhost:4000/api
- Staging: https://blue-plant-05f65f500.4.azurestaticapps.net/api

## Viewing the documentation

Open Swagger Editor at https://editor.swagger.io/
and load the contents of openapi.yaml.

The health endpoint is currently implemented.
The remaining endpoints define the planned Sprint 1
functionality and will be implemented in their
respective development tasks.
