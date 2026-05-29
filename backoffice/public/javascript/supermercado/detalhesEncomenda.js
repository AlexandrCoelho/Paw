let currentFormId = null;
let modalInstance = null;

function verificarCodigoLevantamento(formId) {
    currentFormId = formId;
    
    // Limpar o input e erros anteriores
    const input = document.getElementById('inputCodigoLevantamento');
    const errorMsg = document.getElementById('error-message');
    input.value = '';
    input.classList.remove('is-invalid');
    errorMsg.classList.add('d-none');

    // Inicializar e mostrar o modal
    if (!modalInstance) {
        modalInstance = new bootstrap.Modal(document.getElementById('modalVerificacaoCodigo'));
    }
    modalInstance.show();

    // Focar no input após o modal abrir
    setTimeout(() => input.focus(), 500);
}

document.addEventListener('DOMContentLoaded', function() {
    const btnConfirmar = document.getElementById('btnConfirmarCodigo');
    const inputCodigo = document.getElementById('inputCodigoLevantamento');
    const errorMsg = document.getElementById('error-message');

    if (btnConfirmar) {
        btnConfirmar.addEventListener('click', function() {
            const codigo = inputCodigo.value;

            if (!/^\d{6}$/.test(codigo)) {
                inputCodigo.classList.add('is-invalid');
                errorMsg.classList.remove('d-none');
                return;
            }

            const form = document.getElementById(currentFormId);
            if (!form) return;

            // Adicionar o código ao formulário e submeter
            const hiddenInput = document.createElement("input");
            hiddenInput.type = "hidden";
            hiddenInput.name = "codigoVerificacao";
            hiddenInput.value = codigo;
            form.appendChild(hiddenInput);
            
            form.submit();
        });
    }

    // Permitir submeter com a tecla Enter
    if (inputCodigo) {
        inputCodigo.addEventListener('keypress', function(e) {
            if (e.key === 'Enter') {
                btnConfirmar.click();
            }
        });

        // Limpar erro ao digitar
        inputCodigo.addEventListener('input', function() {
            inputCodigo.classList.remove('is-invalid');
            errorMsg.classList.add('d-none');
        });
    }
});
