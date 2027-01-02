// ==========================================================================
// 🎟️ MÓDULO DE PERSONALIZACIÓN DE TICKET (ADMIN) MULTI-TENANT
// ==========================================================================

window.logoTicketBase64 = null;

window.procesarLogoTicket = function(e) {
    const file = e.target.files[0];
    if (!file) return;

    if (file.size > 500 * 1024) {
        alert('El logo es muy pesado. Usa una imagen de menos de 500 KB.');
        e.target.value = '';
        return;
    }

    const reader = new FileReader();
    reader.onload = function(event) {
        window.logoTicketBase64 = event.target.result;
        const preview = document.getElementById('cfg-ticket-logo-preview');
        if (preview) {
            preview.src = window.logoTicketBase64;
            preview.classList.remove('hidden');
        }
    };
    reader.readAsDataURL(file);
};

window.guardarConfiguracionTicket = async function(e) {
    if (e) e.preventDefault();
    
    const btnSubmit = e.currentTarget;
    const textoOriginal = btnSubmit.innerHTML;
    btnSubmit.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Guardando...';
    btnSubmit.disabled = true;

    const titulo = document.getElementById('cfg-ticket-title').value;
    const encabezado = document.getElementById('cfg-ticket-header')?.value || '';
    const icono = document.getElementById('cfg-ticket-icon').value;
    const telefono = document.getElementById('cfg-ticket-phone').value;
    const piePagina = document.getElementById('cfg-ticket-footer').value;
    
    const inquilinoId = localStorage.getItem('inquilino_id');
    const esInquilino = (inquilinoId && inquilinoId !== 'null' && String(inquilinoId).trim() !== '');

    try {
        const supabase = window.supabaseClient || window.supabase;
        if (!supabase) throw new Error("Supabase no está conectado.");
        
        const payload = { 
            titulo_empresa: titulo, 
            encabezado: encabezado,
            icono: icono, 
            telefono: telefono, 
            pie_pagina: piePagina 
        };
        if (window.logoTicketBase64) {
            payload.logo_base64 = window.logoTicketBase64;
        }
        if (esInquilino) payload.inquilino_id = inquilinoId;

        let queryCheck = supabase.from('configuracion_ticket').select('id');
        if (esInquilino) {
            queryCheck = queryCheck.eq('inquilino_id', inquilinoId);
        } else {
            queryCheck = queryCheck.is('inquilino_id', null);
        }
        
        const { data: existente } = await queryCheck.maybeSingle();

        if (existente && existente.id) {
            // Si ya tiene uno, lo actualiza
            const { error } = await supabase.from('configuracion_ticket').update(payload).eq('id', existente.id);
            if (error) throw error;
        } else {
            // Calcular el próximo ID manualmente
            const { data: maxIdData } = await supabase.from('configuracion_ticket').select('id').order('id', { ascending: false }).limit(1).maybeSingle();
            const nextId = (maxIdData && maxIdData.id) ? parseInt(maxIdData.id) + 1 : 1;
            
            payload.id = nextId;
            
            const { error } = await supabase.from('configuracion_ticket').insert([payload]);
            if (error) throw error;
        }
        
        alert('✅ ¡Configuración del ticket actualizada en la Nube (Supabase)!');
    } catch (err) {
        console.error('Error:', err);
        alert('❌ Error al guardar: ' + err.message);
    } finally {
        btnSubmit.innerHTML = textoOriginal;
        btnSubmit.disabled = false;
    }
};

window.cargarConfiguracionTicket = async function() {
    try {
        const supabase = window.supabaseClient || window.supabase;
        if (!supabase) return;
        
        let queryConfig = supabase.from('configuracion_ticket').select('*');
        const inquilinoId = localStorage.getItem('inquilino_id');
        
        if (inquilinoId && inquilinoId !== 'null' && String(inquilinoId).trim() !== '') {
            queryConfig = queryConfig.eq('inquilino_id', inquilinoId);
        } else {
            queryConfig = queryConfig.is('inquilino_id', null);
        }

        const { data } = await queryConfig.maybeSingle();

        if (data) {
            if (document.getElementById('cfg-ticket-title')) document.getElementById('cfg-ticket-title').value = data.titulo_empresa || '';
            if (document.getElementById('cfg-ticket-header')) document.getElementById('cfg-ticket-header').value = data.encabezado || '';
            if (document.getElementById('cfg-ticket-icon')) document.getElementById('cfg-ticket-icon').value = data.icono || 'fa-clover';
            if (document.getElementById('cfg-ticket-phone')) document.getElementById('cfg-ticket-phone').value = data.telefono || '';
            if (document.getElementById('cfg-ticket-footer')) document.getElementById('cfg-ticket-footer').value = data.pie_pagina || '';
            
            // Cargar vista previa del logo si ya existe en Supabase
            const preview = document.getElementById('cfg-ticket-logo-preview');
            if (data.logo_base64) {
                window.logoTicketBase64 = data.logo_base64;
                if (preview) {
                    preview.src = data.logo_base64;
                    preview.classList.remove('hidden');
                }
            } else if (preview) {
                preview.classList.add('hidden');
            }
        }
    } catch (err) {
        console.error("Error cargando ticket:", err);
    }
};

document.addEventListener('DOMContentLoaded', () => {
    setTimeout(window.cargarConfiguracionTicket, 1000);
});