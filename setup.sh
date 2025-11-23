#!/bin/bash

echo "=== Mockup Generator - Setup Script ==="

echo ""
echo "1. Setting up Backend..."
cd backend

if [ ! -d "venv" ]; then
    echo "Creating virtual environment..."
    python3 -m venv venv
fi

echo "Activating virtual environment..."
source venv/bin/activate

echo "Installing Python dependencies..."
pip install -r requirements.txt

echo ""
echo "2. Setting up Frontend..."
cd ../frontend

echo "Installing Node.js dependencies..."
npm install

echo ""
echo "3. Setting up environment files..."
cd ..
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local

echo ""
echo "=== Setup Complete! ==="
echo ""
echo "To start the application:"
echo ""
echo "Backend:"
echo "  cd backend"
echo "  source venv/bin/activate"
echo "  python manage.py migrate"
echo "  python manage.py createsuperuser"
echo "  python manage.py runserver"
echo ""
echo "Frontend (in another terminal):"
echo "  cd frontend"
echo "  npm run dev"
echo ""
echo "Or use Docker:"
echo "  docker-compose up -d"
echo ""
