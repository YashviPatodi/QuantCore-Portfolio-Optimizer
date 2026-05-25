#!/usr/bin/env bash
# build.sh — Render Build Script
# This script runs during the Render build phase.
# It installs both frontend and backend dependencies, then builds the React app.

set -o errexit  # exit on error

echo "=== Installing backend Python dependencies ==="
pip install -r backend/requirements.txt

echo "=== Installing frontend Node.js dependencies ==="
cd frontend
npm install

echo "=== Building frontend for production ==="
npm run build

echo "=== Build complete! ==="
echo "Frontend built to frontend/dist/"
ls -la dist/
