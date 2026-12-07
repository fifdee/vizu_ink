/*
Login component.
*/
import { login, register, passwordReset, resendVerification } from '../../services/auth.js'

export const Login = () => {
  const container = document.createElement('div')
  container.className = 'min-h-screen flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 bg-slate-50'

  const loginCard = document.createElement('div')
  loginCard.className = 'max-w-md w-full space-y-8 bg-white p-10 rounded-2xl shadow-xl border border-slate-100'

  const header = document.createElement('div')
  header.className = 'text-center'
  header.innerHTML = `
    <img src="/images/logo.webp" alt="Vizu.ink" class="h-16 w-auto mx-auto mb-4" />
    <p class="text-sm text-slate-600">Sign in to your account to continue</p>
  `

  const form = document.createElement('form')
  form.className = 'mt-8 space-y-6'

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

  const forgotPasswordLink = document.createElement('a')
  forgotPasswordLink.href = '#'
  forgotPasswordLink.className = 'text-xs text-primary-600 hover:text-primary-500 block text-right mt-1'
  forgotPasswordLink.textContent = 'Forgot password?'

  let isCooldown = false

  forgotPasswordLink.onclick = async (e) => {
    e.preventDefault()

    if (isCooldown) return

    const email = form.querySelector('#email').value
    if (!email) {
      messageDiv.className = 'text-center text-sm text-amber-600 mt-2'
      messageDiv.textContent = 'Please enter your email address first'
      return
    }

    // Start Cooldown
    isCooldown = true
    forgotPasswordLink.className = 'text-xs text-slate-400 block text-right mt-1 cursor-not-allowed'
    let secondsLeft = 60
    forgotPasswordLink.textContent = `Resend available in ${secondsLeft}s`

    const interval = setInterval(() => {
      secondsLeft--
      if (secondsLeft <= 0) {
        clearInterval(interval)
        isCooldown = false
        forgotPasswordLink.className = 'text-xs text-primary-600 hover:text-primary-500 block text-right mt-1'
        forgotPasswordLink.textContent = 'Forgot password?'
      } else {
        forgotPasswordLink.textContent = `Resend available in ${secondsLeft}s`
      }
    }, 1000)

    try {
      await passwordReset(email)
      messageDiv.className = 'text-center text-sm text-green-600 mt-2'
      messageDiv.textContent = 'Password reset link sent to your email'
    } catch (e) {
      console.error('Password reset error:', e)
      const data = e.response?.data
      messageDiv.className = 'text-center text-sm text-red-600 mt-2'
      if (data && data.detail) {
        messageDiv.textContent = data.detail
      } else if (data) {
        messageDiv.textContent = JSON.stringify(data)
      } else {
        messageDiv.textContent = 'Failed to send reset email (Network or Server Error)'
      }
    }
  }

  form.appendChild(emailGroup)
  form.appendChild(passwordGroup)
  passwordGroup.appendChild(forgotPasswordLink)
  form.appendChild(submitBtn)
  form.appendChild(messageDiv)

  // Check for verification redirect
  if (window.location.hash.includes('confirmed=true')) {
    messageDiv.className = 'text-center text-sm text-green-600 mt-2 font-medium'
    messageDiv.textContent = 'Account verified! You can now log in.'
  }

  form.onsubmit = async (e) => {
    e.preventDefault()
    const email = form.querySelector('#email').value
    const password = form.querySelector('#password').value

    submitBtn.disabled = true
    submitBtn.innerHTML = '<span class="animate-spin inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full mr-2"></span> Signing in...'

    try {
      await login(email, password)
      window.location.reload()
    } catch (error) {
      console.error(error)
      const data = error.response?.data

      let errorMsg = 'Invalid credentials. Please try again.'

      if (data) {
        // Check for specific verification error (often in non_field_errors)
        const allErrors = Object.values(data).flat().join(' ')
        if (allErrors.toLowerCase().includes('verified') || allErrors.toLowerCase().includes('confirm')) {
          errorMsg = 'Please verify your email address. Check your inbox.'

          // Add Resend Button
          const resendBtn = document.createElement('button')
          resendBtn.type = 'button'
          resendBtn.className = 'text-xs text-primary-600 hover:text-primary-800 underline block w-full text-center mt-2'
          resendBtn.textContent = 'Resend Verification Email'
          resendBtn.onclick = async () => {
            resendBtn.disabled = true
            resendBtn.textContent = 'Sending...'
            try {
              await resendVerification(email)
              messageDiv.textContent = 'Verification email sent! Please check your inbox (and spam).'
              messageDiv.className = 'text-center text-sm text-green-600 mt-2'
              resendBtn.remove()
            } catch (e) {
              console.error(e)
              resendBtn.textContent = 'Failed to send'
              resendBtn.disabled = false
            }
          }
          messageDiv.parentElement.appendChild(resendBtn)

        } else if (data.non_field_errors) {
          errorMsg = data.non_field_errors.join(' ')
        } else {
          // Generic field errors
          errorMsg = Object.entries(data).map(([k, v]) => `${v}`).join(' ')
        }
      }

      messageDiv.textContent = errorMsg
      messageDiv.className = 'text-center text-sm text-red-600 mt-2'
      submitBtn.disabled = false
      submitBtn.textContent = 'Sign in'
    }
  }

  const generatorLink = document.createElement('p')
  generatorLink.className = 'text-center text-sm text-slate-500 mt-6'
  generatorLink.innerHTML = `
    <a href="#home" class="flex items-center justify-center gap-2 hover:text-slate-800 transition-colors">
      <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18"/></svg>
      Back to Vizu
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
    <img src="/images/logo.webp" alt="Vizu.ink" class="h-16 w-auto mx-auto mb-4" />
    <p class="text-sm text-slate-600">Get started with your free account</p>
  `

  const form = document.createElement('form')
  form.className = 'mt-8 space-y-6'

  const emailGroup = document.createElement('div')
  emailGroup.innerHTML = `
    <label class="block text-sm font-medium text-slate-700 mb-1">Email</label>
    <input type="email" id="email" name="email" autocomplete="email" required class="input-field" placeholder="you@example.com" />
  `

  const passwordGroup = document.createElement('div')
  passwordGroup.innerHTML = `
    <label class="block text-sm font-medium text-slate-700 mb-1">Password</label>
    <input type="password" id="password" name="password1" autocomplete="new-password" required class="input-field" placeholder="••••••••" />
  `

  const passwordConfirmGroup = document.createElement('div')
  passwordConfirmGroup.innerHTML = `
    <label class="block text-sm font-medium text-slate-700 mb-1">Confirm password</label>
    <input type="password" id="password_confirm" name="password2" autocomplete="new-password" required class="input-field" placeholder="••••••••" />
  `

  const submitBtn = document.createElement('button')
  submitBtn.type = 'submit'
  submitBtn.className = 'w-full btn-primary py-2.5 text-sm font-semibold shadow-lg shadow-primary-500/20'
  submitBtn.textContent = 'Create Account'

  const messageDiv = document.createElement('div')
  messageDiv.className = 'text-center text-sm min-h-[20px]'

  form.appendChild(emailGroup)
  form.appendChild(passwordGroup)
  form.appendChild(passwordConfirmGroup)
  form.appendChild(submitBtn)
  form.appendChild(messageDiv)

  form.onsubmit = async (e) => {
    e.preventDefault()
    const userData = {
      email: form.querySelector('#email').value.trim(),
      password1: form.querySelector('#password').value,
      password2: form.querySelector('#password_confirm').value, // password2 for dj-rest-auth default
    }

    messageDiv.textContent = ''
    submitBtn.disabled = true
    submitBtn.innerHTML = '<span class="animate-spin inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full mr-2"></span> Creating account...'

    try {
      await register(userData)
      // SUCCESS: Show message and hide form items or switch view
      header.innerHTML = `
          <h2 class="text-3xl font-bold text-green-600 tracking-tight">Registration Successful!</h2>
          <p class="mt-4 text-slate-600">Please check your email (${userData.email}) to activate your account.</p>
          <div class="mt-6">
              <a href="#login" class="btn-primary py-2 px-4 rounded shadow">Proceed to Login</a>
          </div>
      `
      form.remove() // Remove the form

    } catch (error) {
      console.error(error)
      messageDiv.className = 'text-center text-sm text-red-600 mt-2'
      if (error.response && error.response.data) {
        const data = error.response.data
        const labels = { email: 'Email', password1: 'Password', password2: 'Confirm password', username: 'Username' }
        messageDiv.textContent = typeof data === 'string' ? data : Object.entries(data).map(([key, val]) => {
          const message = Array.isArray(val) ? val.join(' ') : String(val)
          return ['non_field_errors', 'detail'].includes(key) ? message : `${labels[key] || key}: ${message}`
        }).join(' ')
      } else {
        messageDiv.textContent = 'Error during registration. Please try again.'
      }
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
    <a href="#home" class="flex items-center justify-center gap-2 hover:text-slate-800 transition-colors">
      <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18"/></svg>
      Back to Vizu
    </a>
  `

  registerCard.appendChild(header)
  registerCard.appendChild(form) // Note: will be removed on success
  registerCard.appendChild(loginLink)
  registerCard.appendChild(generatorLink)

  container.appendChild(registerCard)

  return container
}
