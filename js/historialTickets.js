// ==========================================================
// MÓDULO EXCLUSIVO DE HISTORIAL Y ANULACIÓN DE TICKETS
// VERSIÓN BLINDADA (Inmutabilidad Post-Escrutinio y Respaldo JSON)
// ==========================================================

function extraerJugadasSegurasTicket(ticket, jugadasDB = []) {
    if (Array.isArray(jugadasDB) && jugadasDB.length > 0) {
        return jugadasDB;
    }

    let raw = ticket.detalles || ticket.jugadas || ticket.items || [];
    if (typeof raw === 'string') {
        try {
            raw = JSON.parse(raw);
        } catch (e) {
            raw = [];
        }
    }

    return Array.isArray(raw) ? raw : [];
}

function getFechaPanamaHoy() {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Panama' });
}

export async function cargarHistorialTicketsCentral() {
    const tbody = document.getElementById('tabla-historial-tickets') || 
                  document.getElementById('tickets-table-body') ||
                  document.getElementById('historial-tickets-body');

    if (!tbody) return;

    try {
        const supabase = window.supabaseClient || window.supabase || (typeof window.getSupabaseClient === 'function' ? window.getSupabaseClient() : null);
        if (!supabase) return;

        tbody.innerHTML = `<tr><td colspan="8" class="text-center p-4 text-slate-400"><i class="fa-solid fa-spinner fa-spin mr-2"></i> Cargando historial...</td></tr>`;

        const fechaDesde = document.getElementById('filtro-fecha-desde')?.value || getFechaPanamaHoy();
        const fechaHasta = document.getElementById('filtro-fecha-hasta')?.value || fechaDesde;

        const sesion = JSON.parse(localStorage.getItem('usuario_sesion') || '{}');
        const rol = String(sesion.rol || '').toLowerCase();

        let query = supabase.from('tickets').select('*, sorteos(nombre, hora_cierre, estatus, estado)')
            .gte('created_at', `${fechaDesde}T00:00:00-05:00`)
            .lte('created_at', `${fechaHasta}T23:59:59-05:00`);

        const inquilinoId = localStorage.getItem('inquilino_id');
        if (inquilinoId && inquilinoId !== 'null' && inquilinoId !== 'undefined' && String(inquilinoId).trim() !== '') {
            query = query.eq('inquilino_id', inquilinoId);
        } else {
            query = query.is('inquilino_id', null);
        }

        if (rol.includes('supervisor')) {
            const zonaSup = String(sesion.zona || '').trim().toLowerCase();
            const { data: bData } = await supabase.from('bancas').select('id, zona');
            const idsPermitidos = (bData || []).filter(b => String(b.zona || '').trim().toLowerCase() === zonaSup).map(b => String(b.id));
            query = query.in('banca_id', idsPermitidos.length > 0 ? idsPermitidos : ['-1']);
        } else if (!rol.includes('admin') && !rol.includes('supervisor')) {
            const nombreUsr = sesion.nombre || sesion.nombre_banca || sesion.username;
            const { data: bData } = await supabase.from('bancas').select('id').or(`nombre_banca.eq.${nombreUsr},vendedor_nombre.eq.${nombreUsr}`);
            const idsPermitidos = (bData || []).map(b => String(b.id));
            query = query.in('banca_id', idsPermitidos.length > 0 ? idsPermitidos : ['-1']);
        }

        const [{ data: tickets, error }, { data: resultadosHoy }] = await Promise.all([
            query.order('created_at', { ascending: false }),
            supabase.from('resultados').select('sorteo_id, fecha, p1, primero').gte('fecha', fechaDesde).lte('fecha', fechaHasta)
        ]);

        if (error) throw error;
        tbody.innerHTML = '';

        if (!tickets || tickets.length === 0) {
            tbody.innerHTML = '<tr><td colspan="8" class="text-center p-4 text-slate-400">No hay tickets registrados en este rango.</td></tr>';
            return;
        }

        // Mapa de sorteos que ya tienen resultado publicado por fecha
        const sorteosConResultado = new Set(
            (resultadosHoy || [])
                .filter(r => r.p1 || r.primero)
                .map(r => `${r.sorteo_id}_${r.fecha}`)
        );

        tickets.forEach(t => {
            const tr = document.createElement('tr');
            tr.className = 'hover:bg-slate-800/50 border-b border-slate-700/50 text-xs text-center';

            const codigoRef = t.codigo || t.codigo_ticket || t.folio || t.id;
            const fecha = t.created_at ? new Date(t.created_at).toLocaleString('es-PA', { timeZone: 'America/Panama' }) : '--';
            const fechaTicketISO = t.fecha || (t.created_at ? new Date(t.created_at).toLocaleDateString('en-CA', { timeZone: 'America/Panama' }) : getFechaPanamaHoy());
            const listaJugadas = extraerJugadasSegurasTicket(t, []);
            const cantJugadas = listaJugadas.length > 0 ? `${listaJugadas.length} ap.` : (t.sorteos?.nombre || 'Varias');
            const bancaNom = t.banca_nombre || t.vendedor_nombre || 'Banca';
            const montoVenta = Number(t.total || t.monto_total || t.monto || 0).toFixed(2);
            const montoPremioNum = Number(t.premio || t.monto_premio || 0);
            const montoPremio = montoPremioNum.toFixed(2);

            const estatus = String(t.estatus || t.estado || 'pendiente').toLowerCase().trim();
            const yaTieneResultado = sorteosConResultado.has(`${t.sorteo_id}_${fechaTicketISO}`);

            let badgeClass = 'bg-amber-500/10 text-amber-400 border-amber-500/20';
            let estatusText = 'PENDIENTE';

            if (estatus === 'pagado') {
                badgeClass = 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20';
                estatusText = `PAGADO ($${montoPremio})`;
            } else if (estatus === 'premiado' || estatus === 'ganador' || montoPremioNum > 0) {
                badgeClass = 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
                estatusText = `PREMIADO`;
            } else if (['no_premiado', 'perdedor', 'escrutado', 'finalizado'].includes(estatus)) {
                badgeClass = 'bg-slate-500/10 text-slate-400 border-slate-500/20';
                estatusText = 'NO PREMIADO';
            } else if (estatus === 'cancelado' || estatus === 'anulado') {
                badgeClass = 'bg-rose-500/10 text-rose-400 border-rose-500/20';
                estatusText = 'CANCELADO';
            }

            // Candado estricto: solo anulable si está pendiente, sin premio y sin resultado publicado
            const esAnulable = (estatus === 'pendiente' && montoPremioNum === 0 && !yaTieneResultado);

            tr.innerHTML = `
                <td class="p-3 font-mono font-bold text-cyan-400">${codigoRef}</td>
                <td class="p-3 text-slate-300 text-[11px]">${fecha}</td>
                <td class="p-3 text-slate-300">${bancaNom}</td>
                <td class="p-3 text-slate-300">${cantJugadas}</td>
                <td class="p-3 font-mono font-bold text-emerald-400">$${montoVenta}</td>
                <td class="p-3 font-mono font-bold ${montoPremioNum > 0 ? 'text-amber-400' : 'text-white'}">$${montoPremio}</td>
                <td class="p-3"><span class="px-2 py-0.5 rounded text-[10px] font-bold border ${badgeClass}">${estatusText}</span></td>
                <td class="p-3 flex justify-center items-center space-x-2">
                    <button onclick="window.verDesgloseDirecto('${t.id}')" title="Ver Desglose de Jugadas" 
                            class="bg-cyan-600/20 hover:bg-cyan-600 text-cyan-400 hover:text-white w-8 h-8 rounded-lg flex items-center justify-center transition-colors">
                        <i class="fa-solid fa-eye"></i>
                    </button>
                    <button onclick="window.buxyAccionTicket('${t.id}', 'ver')" title="Opciones de Emisión" 
                            class="bg-emerald-600/20 hover:bg-emerald-600 text-emerald-400 hover:text-white w-8 h-8 rounded-lg flex items-center justify-center transition-colors">
                        <i class="fa-solid fa-print"></i>
                    </button>
                    ${esAnulable ? `
                    <button onclick="window.cancelarTicketDefinitivo('${codigoRef}')" title="Anular Ticket" 
                            class="bg-rose-600/20 hover:bg-rose-600 text-rose-400 hover:text-white w-8 h-8 rounded-lg flex items-center justify-center transition-colors">
                        <i class="fa-solid fa-ban"></i>
                    </button>` : '<span class="text-slate-500 bg-slate-800 w-8 h-8 rounded-lg flex items-center justify-center" title="Ticket bloqueado (ya escrutado o cerrado)"><i class="fa-solid fa-lock"></i></span>'}
                </td>
            `;
            tbody.appendChild(tr);
        });

    } catch (err) {
        console.error("❌ Error al cargar historial:", err);
    }
}
window.cargarHistorialTickets = cargarHistorialTicketsCentral;
window.cargarHistorialTicketsCentral = cargarHistorialTicketsCentral;

// ==========================================================
// 🧠 CEREBRO DE ACCIONES (CON BÚSQUEDA UNIVERSAL Y RESPALDO JSON)
// ==========================================================
if (typeof window !== 'undefined') {

    async function buscarTicketUniversal(supabase, ticketInput) {
        if (ticketInput && typeof ticketInput === 'object' && (ticketInput.detalles || ticketInput.jugadas)) {
            return ticketInput;
        }

        const identificador = typeof ticketInput === 'object'
            ? String(ticketInput.id || ticketInput.codigo_ticket || ticketInput.codigo || ticketInput.folio || '').trim()
            : String(ticketInput || '').trim();

        if (!identificador) return null;

        if (/^\d+$/.test(identificador)) {
            const { data } = await supabase.from('tickets').select('*').eq('id', parseInt(identificador, 10)).maybeSingle();
            if (data) return data;
        }

        const { data: porCodigo } = await supabase
            .from('tickets')
            .select('*')
            .or(`codigo_ticket.eq.${identificador},codigo.eq.${identificador},folio.eq.${identificador}`)
            .maybeSingle();

        return porCodigo || null;
    }

    window.buxyAccionTicket = async function(ticketInput, accion) {
        try {
            const supabase = window.supabaseClient || window.supabase || (typeof window.getSupabaseClient === 'function' ? window.getSupabaseClient() : null);
            if (!supabase) throw new Error("Sin conexión a la Base de Datos.");

            const ticket = await buscarTicketUniversal(supabase, ticketInput);
            if (!ticket) throw new Error("No se encontró el ticket.");

            const { data: jugadasDB } = await supabase.from('jugadas').select('*').eq('ticket_id', ticket.id);
            const jugadasFinales = extraerJugadasSegurasTicket(ticket, jugadasDB || []);

            const nombreBanca = ticket.banca_nombre || ticket.vendedor_nombre || 'Banca General';

            const ticketData = {
                ...ticket,
                codigo_ticket: ticket.codigo_ticket || ticket.folio || ticket.codigo || 'BX-000000',
                monto_total: parseFloat(ticket.monto_total || ticket.total || ticket.monto || 0).toFixed(2),
                banca_nombre: nombreBanca,
                detalles: jugadasFinales,
                jugadas: jugadasFinales
            };

            if (accion === 'ver') {
                if (typeof window.mostrarOpcionesExportacionTicket === 'function') {
                    window.mostrarOpcionesExportacionTicket(ticketData);
                }
            } else if (accion === 'imprimir') {
                if (typeof window.imprimirTicketTermica === 'function') {
                    window.imprimirTicketTermica(ticketData);
                }
            } else if (accion === 'detalle') {
                window.verDesgloseDirecto(ticket.id);
            }
        } catch (err) {
            console.error(err);
            alert("❌ " + err.message);
        }
    };

    window.cancelarTicketDefinitivo = async function(ticketRef) {
        if (!confirm(`¿Está seguro de que desea CANCELAR el ticket "${ticketRef}"?`)) return;
        try {
            const supabase = window.supabaseClient || window.supabase;
            const ticket = await buscarTicketUniversal(supabase, ticketRef);
            if (!ticket) throw new Error("No se encontró el ticket.");

            const estActual = String(ticket.estatus || ticket.estado || 'pendiente').toLowerCase();
            if (estActual !== 'pendiente' || Number(ticket.premio || ticket.monto_premio || 0) > 0) {
                throw new Error("SEGURIDAD FINANCIERA: Este ticket ya fue escrutado y no puede ser anulado.");
            }

            if (ticket.sorteo_id) {
                const fechaT = ticket.fecha || new Date(ticket.created_at).toLocaleDateString('en-CA', { timeZone: 'America/Panama' });
                const [{ data: sData }, { data: rData }] = await Promise.all([
                    supabase.from('sorteos').select('hora_cierre, estatus, estado').eq('id', ticket.sorteo_id).maybeSingle(),
                    supabase.from('resultados').select('id, p1, primero').eq('sorteo_id', ticket.sorteo_id).eq('fecha', fechaT).maybeSingle()
                ]);

                if (rData && (rData.p1 || rData.primero)) {
                    throw new Error("SEGURIDAD FINANCIERA: Este sorteo ya tiene resultados registrados; prohibido anular.");
                }

                if (sData) {
                    const estatus = String(sData.estatus || sData.estado || 'ACTIVO').toUpperCase();
                    if (estatus !== 'ACTIVO' && estatus !== 'ABIERTO') throw new Error("El sorteo ya no está activo.");
                    const ahoraStr = new Date().toLocaleTimeString('en-GB', { timeZone: 'America/Panama', hour12: false });
                    if (fechaT === getFechaPanamaHoy() && ahoraStr >= (sData.hora_cierre || '23:59:00')) {
                        throw new Error("Hora de cierre superada. Prohibido anular.");
                    }
                }
            }

            const { data, error } = await supabase.rpc('cancelar_ticket_universal', { p_referencia: String(ticketRef) });
            if (error) throw error;
            if (data && data.success) {
                alert(`✅ ${data.message}`);
                cargarHistorialTicketsCentral();
            } else {
                alert(`⚠️ ${data?.message || 'Error al cancelar'}`);
            }
        } catch (err) {
            alert("❌ Error: " + err.message);
        }
    };

    window.verDesgloseDirecto = async function(ticketId) {
        try {
            const supabase = window.supabaseClient || window.supabase || (typeof window.getSupabaseClient === 'function' ? window.getSupabaseClient() : null);
            if (!supabase) throw new Error("Sin conexión a la Base de Datos.");

            const ticket = await buscarTicketUniversal(supabase, ticketId);
            if (!ticket) throw new Error("No se encontró el ticket en la base de datos.");

            let nombreSorteo = ticket.sorteo_nombre || 'Sorteo General';
            if (!ticket.sorteo_nombre && ticket.sorteo_id) {
                try {
                    const { data: sData } = await supabase.from('sorteos').select('nombre').eq('id', ticket.sorteo_id).maybeSingle();
                    if (sData && sData.nombre) nombreSorteo = sData.nombre;
                } catch(e) {}
            }

            const { data: jugadasDB } = await supabase.from('jugadas').select('*').eq('ticket_id', ticket.id);
            const listaJugadas = extraerJugadasSegurasTicket(ticket, jugadasDB || []);

            let filasHTML = '';
            let sumaApostadoReal = 0;
            let sumaPremioReal = 0;

            if (listaJugadas.length === 0) {
                filasHTML = '<tr><td colspan="4" class="text-center p-4 text-slate-400 text-xs">No hay jugadas registradas.</td></tr>';
            } else {
                listaJugadas.forEach(j => {
                    const num = j.numero || j.num1 || j.jugada || '--';
                    const tipo = String(j.tipo || 'Directo').toUpperCase();
                    const monto = parseFloat(j.monto || j.amount || j.monto_apostado || 0);
                    const premio = parseFloat(j.premio || j.monto_premio || 0);

                    sumaApostadoReal += monto;
                    sumaPremioReal += premio;

                    const esGanador = premio > 0;
                    filasHTML += `
                        <tr class="border-b border-slate-700/50 text-xs hover:bg-slate-700/30">
                            <td class="p-2.5 text-center font-black text-white tracking-widest">${num}</td>
                            <td class="p-2.5 text-center text-cyan-300 font-semibold">${tipo}</td>
                            <td class="p-2.5 text-center text-emerald-400 font-mono">$${monto.toFixed(2)}</td>
                            <td class="p-2.5 text-center font-mono font-bold ${esGanador ? 'text-amber-400' : 'text-slate-500'}">$${premio.toFixed(2)}</td>
                        </tr>
                    `;
                });
            }

            const premioTicketTotal = Math.max(sumaPremioReal, parseFloat(ticket.premio || ticket.monto_premio || 0));
            const estRaw = String(ticket.estatus || ticket.estado || 'PENDIENTE').toUpperCase();
            let estadoReal = premioTicketTotal > 0 ? 'PREMIADO' : estRaw;
            if (['ESCRUTADO', 'PERDEDOR', 'NO_PREMIADO'].includes(estRaw) && premioTicketTotal === 0) {
                estadoReal = 'NO PREMIADO';
            }

            const modalPrevio = document.getElementById('modal-desglose-puro');
            if (modalPrevio) modalPrevio.remove();

            const modalHTML = `
                <div id="modal-desglose-puro" class="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4 animate-fade-in">
                    <div class="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden flex flex-col">
                        <div class="bg-slate-800 p-4 flex justify-between items-center border-b border-slate-700">
                            <h3 class="text-white font-bold text-base flex items-center">
                                <i class="fa-solid fa-eye text-cyan-400 mr-2"></i> Detalle de Jugadas
                            </h3>
                            <button onclick="document.getElementById('modal-desglose-puro').remove()" class="text-slate-400 hover:text-rose-400 transition text-lg px-2">
                                <i class="fa-solid fa-xmark"></i>
                            </button>
                        </div>
                        <div class="p-4 bg-slate-800/50 grid grid-cols-2 gap-3 border-b border-slate-700/50 text-xs">
                            <div>
                                <span class="text-slate-400 font-bold">Folio:</span> <strong class="text-cyan-400 font-mono">${ticket.codigo_ticket || ticket.folio || 'BX'}</strong>
                            </div>
                            <div class="text-right">
                                <span class="text-slate-400 font-bold">Estado:</span> <strong class="${estadoReal === 'PREMIADO' ? 'text-amber-400' : 'text-slate-300'} uppercase">${estadoReal}</strong>
                            </div>
                            <div class="col-span-2 pt-2 border-t border-slate-700/50 mt-1">
                                <span class="text-slate-400 font-bold">Sorteo:</span> <strong class="text-emerald-300 uppercase">${nombreSorteo}</strong>
                            </div>
                        </div>
                        <div class="overflow-y-auto max-h-60 bg-slate-900">
                            <table class="w-full">
                                <thead class="bg-slate-800 text-[10px] text-slate-400 uppercase sticky top-0">
                                    <tr>
                                        <th class="p-2 text-center">Número</th>
                                        <th class="p-2 text-center">Tipo</th>
                                        <th class="p-2 text-center">Apostado</th>
                                        <th class="p-2 text-center">Premio</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${filasHTML}
                                </tbody>
                            </table>
                        </div>
                        <div class="p-4 bg-slate-800 border-t border-slate-700 flex justify-between items-center">
                            <div>
                                <span class="text-slate-400 text-[10px] uppercase font-bold">Total Venta:</span>
                                <p class="text-emerald-400 font-mono font-bold text-sm">$${sumaApostadoReal.toFixed(2)}</p>
                            </div>
                            <div class="text-right">
                                <span class="text-slate-400 text-[10px] uppercase font-bold">Total Premio:</span>
                                <p class="text-amber-400 font-mono font-black text-lg">$${premioTicketTotal.toFixed(2)}</p>
                            </div>
                        </div>
                    </div>
                </div>
            `;
            document.body.insertAdjacentHTML('beforeend', modalHTML);

        } catch (err) {
            console.error(err);
            alert("❌ No se pudo cargar el detalle: " + err.message);
        }
    };

    window.reimpresionUnificadaPOS = (id) => window.buxyAccionTicket(id, 'ver');
    window.reimprimirTicketUnificado = (id) => window.buxyAccionTicket(id, 'ver');
    window.verTicketDetalleDirecto = (id) => window.buxyAccionTicket(id, 'ver');
    window.verTicketDetalle = (id) => window.buxyAccionTicket(id, 'ver');
    window.showTicketModal = (id) => window.buxyAccionTicket(id, 'ver');
    window.anularTicket = window.cancelarTicketDefinitivo;
}