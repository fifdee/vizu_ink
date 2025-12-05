/*
Login component.
*/
import { login, register } from '../../services/auth.js'

export const Login = () => {
  const container = document.createElement('div')
  container.className = 'min-h-screen flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 bg-slate-50'

  const loginCard = document.createElement('div')
  loginCard.className = 'max-w-md w-full space-y-8 bg-white p-10 rounded-2xl shadow-xl border border-slate-100'

  const header = document.createElement('div')
  header.className = 'text-center'
  header.innerHTML = `
    <h2 class="text-3xl font-bold text-slate-900 tracking-tight">Welcome back</h2>
    <p class="mt-2 text-sm text-slate-600">Sign in to your account to continue</p>
  `

  const form = document.createElement('form')
  form.className = 'mt-8 space-y-6'

  const usernameGroup = document.createElement('div')
  usernameGroup.innerHTML = `
    <label class="block text-sm font-medium text-slate-700 mb-1">Username</label>
    <input type="text" id="username" required class="input-field" placeholder="Enter your username" />
  `

  const passwordGroup = document.createElement('div')
  passwordGroup.innerHTML = `
    <label class="block text-sm font-medium text-slate-700 mb-1">Password</label>
    <input type="password" id="password" required class="input-field" placeholder="••••••••" />
  `

  const submitBtn = document.createElement('button')
  submitBtn.type = 'submit'
  submitBtn.className = 'w-full btn-primary py-2.5 text-sm font-semibold shadow-lg shadow-primary-500/20'
  submitBtn.textContent = 'Sign in'

  const registerLink = document.createElement('p')
  registerLink.className = 'text-center text-sm text-slate-600 mt-4'
  registerLink.innerHTML = `
    Don't have an account? <a href="#" id="register-link" class="font-medium text-primary-600 hover:text-primary-500 transition-colors">Create an account</a>
  `

  const messageDiv = document.createElement('div')
  messageDiv.className = 'text-center text-sm min-h-[20px]'

  form.appendChild(usernameGroup)
  form.appendChild(passwordGroup)
  form.appendChild(submitBtn)
  form.appendChild(messageDiv)

  form.onsubmit = async (e) => {
    e.preventDefault()
    const username = form.querySelector('#username').value
    const password = form.querySelector('#password').value

    submitBtn.disabled = true
    submitBtn.innerHTML = '<span class="animate-spin inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full mr-2"></span> Signing in...'

    try {
      await login(username, password)
      window.location.reload()
    } catch (error) {
      messageDiv.className = 'text-center text-sm text-red-600 mt-2'
      messageDiv.textContent = 'Invalid credentials. Please try again.'
      submitBtn.disabled = false
      submitBtn.textContent = 'Sign in'
    }
  }

  const generatorLink = document.createElement('p')
  generatorLink.className = 'text-center text-sm text-slate-500 mt-6'
  generatorLink.innerHTML = `
    <a href="#generator" class="flex items-center justify-center gap-2 hover:text-slate-800 transition-colors">
      <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18"/></svg>
      Back to Generator
    </a>
  `

  loginCard.appendChild(header)
  loginCard.appendChild(form)
  loginCard.appendChild(registerLink)
  loginCard.appendChild(generatorLink)

  registerLink.querySelector('#register-link').onclick = (e) => {
    e.preventDefault()
    window.location.hash = '#register'
  }

  container.appendChild(loginCard)

  return container
}

export const Register = () => {
  const container = document.createElement('div')
  container.className = 'min-h-screen flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 bg-slate-50'

  const registerCard = document.createElement('div')
  registerCard.className = 'max-w-md w-full space-y-8 bg-white p-10 rounded-2xl shadow-xl border border-slate-100'

  const header = document.createElement('div')
  header.className = 'text-center'
  header.innerHTML = `
    <h2 class="text-3xl font-bold text-slate-900 tracking-tight">Create account</h2>
    <p class="mt-2 text-sm text-slate-600">Get started with your free account</p>
  `

  const form = document.createElement('form')
  form.className = 'mt-8 space-y-6'

  const usernameGroup = document.createElement('div')
  usernameGroup.innerHTML = `
    <label class="block text-sm font-medium text-slate-700 mb-1">Username</label>
    <input type="text" id="username" required class="input-field" placeholder="Choose a username" />
  `

  const emailGroup = document.createElement('div')
  emailGroup.innerHTML = `
    <label class="block text-sm font-medium text-slate-700 mb-1">Email</label>
    <input type="email" id="email" required class="input-field" placeholder="you@example.com" />
  `

  const passwordGroup = document.createElement('div')
  passwordGroup.innerHTML = `
    <label class="block text-sm font-medium text-slate-700 mb-1">Password</label>
    <input type="password" id="password" required class="input-field" placeholder="••••••••" />
  `

  const passwordConfirmGroup = document.createElement('div')
  passwordConfirmGroup.innerHTML = `
    <label class="block text-sm font-medium text-slate-700 mb-1">Confirm password</label>
    <input type="password" id="password_confirm" required class="input-field" placeholder="••••••••" />
  `

  const submitBtn = document.createElement('button')
  submitBtn.type = 'submit'
  submitBtn.className = 'w-full btn-primary py-2.5 text-sm font-semibold shadow-lg shadow-primary-500/20'
  submitBtn.textContent = 'Create Account'

  const messageDiv = document.createElement('div')
  messageDiv.className = 'text-center text-sm min-h-[20px]'

  form.appendChild(usernameGroup)
  form.appendChild(emailGroup)
  form.appendChild(passwordGroup)
  form.appendChild(passwordConfirmGroup)
  form.appendChild(submitBtn)
  form.appendChild(messageDiv)

  form.onsubmit = async (e) => {
    e.preventDefault()
    const userData = {
      username: form.querySelector('#username').value,
      email: form.querySelector('#email').value,
      password: form.querySelector('#password').value,
      password_confirm: form.querySelector('#password_confirm').value,
    }

    submitBtn.disabled = true
    submitBtn.innerHTML = '<span class="animate-spin inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full mr-2"></span> Creating account...'

    try {
      await register(userData)
      window.location.reload()
    } catch (error) {
      messageDiv.className = 'text-center text-sm text-red-600 mt-2'
      messageDiv.textContent = 'Error during registration. Please try again.'
      submitBtn.disabled = false
      submitBtn.textContent = 'Create Account'
    }
  }

  const loginLink = document.createElement('p')
  loginLink.className = 'text-center text-sm text-slate-600 mt-4'
  loginLink.innerHTML = `
    Already have an account? <a href="#" id="login-link" class="font-medium text-primary-600 hover:text-primary-500 transition-colors">Sign in</a>
  `

  loginLink.querySelector('#login-link').onclick = (e) => {
    e.preventDefault()
    window.location.hash = '#login'
  }

  const generatorLink = document.createElement('p')
  generatorLink.className = 'text-center text-sm text-slate-500 mt-6'
  generatorLink.innerHTML = `
    <a href="#generator" class="flex items-center justify-center gap-2 hover:text-slate-800 transition-colors">
      <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18"/></svg>
      Back to Generator
    </a>
  `

  registerCard.appendChild(header)
  registerCard.appendChild(form)
  registerCard.appendChild(loginLink)
  registerCard.appendChild(generatorLink)

  container.appendChild(registerCard)

  return container
}
