import './styles/index.css'
import App from './App.js'

const app = document.getElementById('app')
app.innerHTML = ''
app.appendChild(App())
