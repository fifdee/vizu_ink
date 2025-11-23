#!/bin/bash

echo "Activating virtual environment..."
source .venv/bin/activate

echo "Running migrations..."
python manage.py migrate

echo "Starting development server..."
python manage.py runserver
