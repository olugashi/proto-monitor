# syntax=docker/dockerfile:1
#
# Multi-stage build for the Proto Monitor.
#   1. client-build : Vite/React -> static assets (client/dist)
#   2. api-build    : dotnet publish of ProtoMonitor.API
#   3. runtime      : ASP.NET Core image serving the API + the built client from wwwroot
#
# In Production there is ONE process and ONE port: the API serves /api, /hubs and the client UI.
# No Node is present at runtime.
#
# All packages are public. In a closed network, put a nuget.config that points at your own feed next to
# this file, and set the npm registry in client/.npmrc.

# ---------- 1. Build the client ----------
FROM node:22-alpine AS client-build
WORKDIR /client
COPY client/package*.json client/.npmrc* ./
RUN npm ci
COPY client/ ./
RUN npm run build          # -> /client/dist

# ---------- 2. Build/publish the API ----------
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS api-build
WORKDIR /src
# nuget.config is optional; it is needed only for a private package feed.
COPY Directory.Build.props nuget.config* ./
COPY ProtoMonitor.API/ ProtoMonitor.API/
COPY ProtoMonitor.Component/ ProtoMonitor.Component/
RUN dotnet restore ProtoMonitor.API/ProtoMonitor.API.csproj
RUN dotnet publish ProtoMonitor.API/ProtoMonitor.API.csproj -c Release -o /app/publish --no-restore

# ---------- 3. Runtime image ----------
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
COPY --from=api-build /app/publish ./
# Place the built client where the API's ResolveClientFileProvider looks (wwwroot candidate).
COPY --from=client-build /client/dist ./wwwroot

# The ICD is one NuGet package, plugin/icd.nupkg. It is empty at first: load the ICD from the menu of the
# app. To keep it when the container is created again, mount a named volume here (see docker-compose.yml).
RUN mkdir -p /app/plugin

ENV ASPNETCORE_ENVIRONMENT=Production \
    ASPNETCORE_URLS=http://+:5000
EXPOSE 5000
ENTRYPOINT ["dotnet", "ProtoMonitor.API.dll"]
