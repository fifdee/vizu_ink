@echo off
echo Activating virtual environment...
call .venv\Scripts\activate

echo Running migrations...
python manage.py migrate

echo Starting development server...
python manage.py runserver

pause
