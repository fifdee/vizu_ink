
export const TermsOfUse = () => {
  const container = document.createElement('div')
  // Added h-full and overflow-y-auto for scrolling
  container.className = 'w-full h-full overflow-y-auto px-4 sm:px-6 lg:px-8 py-12'

  const content = document.createElement('div')
  content.className = 'max-w-4xl mx-auto prose prose-slate'

  content.innerHTML = `
      <h1>Terms of Use</h1>
      <p class="text-sm text-gray-500">Last updated: ${new Date().toLocaleDateString()}</p>
  
      <div class="bg-blue-50 border-l-4 border-blue-500 p-4 my-6">
        <p class="text-blue-700 font-medium m-0">
          <strong>Open Beta Notice:</strong> This website is currently in Open Beta ("Beta"). 
          The Service is provided "AS IS" and "AS AVAILABLE" for testing and feedback purposes. 
          All features are currently free, but I reserve the right to introduce paid subscription plans for certain features in the future.
        </p>
      </div>

      <div class="bg-green-50 border-l-4 border-green-500 p-4 my-6">
        <h3 class="text-green-800 font-bold text-lg mt-0 mb-2">Commercial Use Allowed</h3>
        <p class="text-green-700 font-medium m-0">
          You are free to use any <strong>Generated Mockups</strong> (the final images you download) for both <strong>personal and commercial purposes</strong>. 
          You own the rights to the mockups you generate using this Service.
        </p>
      </div>
  
      <h2>1. Acceptance of Terms</h2>
      <p>
        By accessing and using <strong>Kamil Nowicki</strong> (the "Service"), you accept and agree to be bound by the terms and provision of this agreement. 
        In addition, when using these particular services, you shall be subject to any posted guidelines or rules applicable to such services.
      </p>
  
      <h2>2. User Accounts</h2>
      <p>
        To access certain features of the Service, you may be required to register for an account. You agree to utilize a strong password and keep your password confidential. 
        You are responsible for all activity on your account. I reserve the right to terminate accounts that violate these Terms.
      </p>
  
      <h2>3. Intellectual Property Rights</h2>
      <h3>Your Content & Community Sharing</h3>
      <p>
        You retain ownership of any images, designs, or other content you upload to the Service, including Base Images for mockups ("User Content").
      </p>
      <div class="bg-amber-50 border-l-4 border-amber-500 p-4 my-4">
        <p class="text-amber-700 font-medium m-0">
          <strong>Public Community License:</strong> 
          Currently, and for all users on the Free/Open Beta plan, any Mockup Template you create is <strong>public by default</strong>. 
          This means your templates become part of the community library and can be used by other users.
        </p>
      </div>
      <p>
        <strong>Grant of License to Other Users:</strong> By creating a public Template, you grant every other user of the Service a non-exclusive, worldwide, royalty-free license to use your Template to generate their own mockups (derivative works) for their own personal or commercial use.
      </p>
      <p>
        <strong>Irrevocable License upon Approval:</strong> You acknowledge that once your Template is reviewed and <strong>approved</strong> by an administrator, it becomes a permanent part of the Service's public library. 
        Upon approval, the licenses granted above become <strong>perpetual and irrevocable</strong> to ensure the stability and continuity of the library for all users. 
        You will not be able to delete or modify Approved Templates.
      </p>
      <p>
        <strong>Grant of License to Me:</strong> You grant me a non-exclusive, worldwide, royalty-free, sublicensable license to use, reproduce, modify, display, and distribute your User Content in connection with operating and providing the Service.
      </p>
      <p>
        <strong>Your Warranty:</strong> You represent and warrant that you own or have the necessary rights to upload your User Content and to grant the licenses described above. You agree not to upload copyrighted material for which you do not have the rights to share.
      </p>
      <h3>My Content</h3>
      <p>
        The Service, including templates, software, text, and graphics (excluding User Content), is owned by Kamil Nowicki and is protected by copyright and other intellectual property laws.
      </p>
  
      <h2>4. Prohibited Conduct</h2>
      <p>You agree not to use the Service to:</p>
      <ul>
        <li>Upload content that is illegal, offensive, or violates the rights of others.</li>
        <li>Reverse engineer, decompile, or disassemble any aspect of the Service.</li>
        <li>Use the Service for any purpose that is unlawful or prohibited by these Terms.</li>
        <li>Exploit the Service for unauthorized commercial purposes.</li>
      </ul>
  
      <h2>5. Payment Terms</h2>
      <p>
        While the Service is currently in Open Beta and free of charge, I reserve the right to charge fees for future access to certain features. 
        If I do so, you will be notified in advance. All payments will be processed securely through my payment provider, Stripe. 
        By providing a payment method, you expressly authorize me to charge the applicable fees via Stripe.
      </p>
  
      <h2>6. Disclaimer of Warranties</h2>
      <p>
        The Service is provided on an "AS IS" and "AS AVAILABLE" basis. Kamil Nowicki expressly disclaims all warranties of any kind, whether express or implied, including, but not limited to, the implied warranties of merchantability, fitness for a particular purpose, and non-infringement.
      </p>
  
      <h2>7. Limitation of Liability</h2>
      <p>
        In no event shall Kamil Nowicki, nor my affiliates, directors, employees, agents, suppliers, or licensors, be liable for any indirect, incidental, special, consequential or punitive damages, including without limitation, loss of profits, data, use, goodwill, or other intangible losses, resulting from your access to or use of or inability to access or use the Service.
      </p>
  
      <h2>8. Governing Law</h2>
      <p>
        These Terms shall be governed and construed in accordance with the laws of Poland (competent court: District Court in Wejherowo), without regard to its conflict of law provisions.
      </p>
  
      <h2>9. Changes to Terms</h2>
      <p>
        I reserve the right, at my sole discretion, to modify or replace these Terms at any time. If a revision is material, I will try to provide at least 30 days' notice prior to any new terms taking effect.
      </p>
  
      <h2>10. Contact Me</h2>
      <p>
        If you have any questions about these Terms, please contact me at vizu@vizu.ink.
      </p>
    `

  container.appendChild(content)
  return container
}
