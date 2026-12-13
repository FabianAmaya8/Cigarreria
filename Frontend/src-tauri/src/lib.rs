/// Punto de entrada compartido por escritorio (`main.rs`) y Android.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[allow(unused_mut)]
    let mut builder = tauri::Builder::default();

    // Escritorio: un solo proceso, varias ventanas. Si la app ya está abierta, un nuevo inicio
    // (acceso directo, menú) abre otra ventana del mismo proceso, por ejemplo para tener el POS en
    // varias pantallas. Todas comparten sesión, servidor y actualizador. Debe registrarse antes que
    // los demás plugins.
    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            abrir_otra_ventana(app);
        }));
    }

    builder
        // Abrir enlaces en el navegador del sistema (descarga del APK en Android).
        .plugin(tauri_plugin_opener::init())
        // Reiniciar la app después de instalar una actualización.
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            // Actualizaciones firmadas (PLAN_TAURI.md, Fase 7): endpoint, clave pública y modo de
            // instalación vienen de `plugins.updater` en tauri.conf.json. Android no lo admite: allí
            // el frontend consulta el Worker y abre la descarga del APK.
            #[cfg(desktop)]
            app.handle()
                .plugin(tauri_plugin_updater::Builder::new().build())?;

            // El registro en consola solo se activa en compilaciones de desarrollo.
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error al iniciar la aplicación de Tauri");
}

/// Abre otra ventana igual a la principal (`app.windows[0]` de tauri.conf.json) con la etiqueta
/// `ventana-N`, que es la que reconocen los permisos de `capabilities/`.
#[cfg(desktop)]
fn abrir_otra_ventana(app: &tauri::AppHandle) {
    use std::sync::atomic::{AtomicUsize, Ordering};
    use tauri::Manager;

    static SIGUIENTE: AtomicUsize = AtomicUsize::new(2);

    let Some(mut configuracion) = app.config().app.windows.first().cloned() else {
        return;
    };
    let mut numero = SIGUIENTE.fetch_add(1, Ordering::Relaxed);
    while app.get_webview_window(&format!("ventana-{numero}")).is_some() {
        numero = SIGUIENTE.fetch_add(1, Ordering::Relaxed);
    }
    configuracion.label = format!("ventana-{numero}");
    configuracion.title = format!("{} ({numero})", configuracion.title);

    // Crear la ventana fuera del callback evita bloqueos del bucle de eventos en Windows.
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        match tauri::WebviewWindowBuilder::from_config(&app, &configuracion).and_then(|v| v.build()) {
            Ok(ventana) => {
                let _ = ventana.set_focus();
            }
            Err(error) => eprintln!("No se pudo abrir otra ventana: {error}"),
        }
    });
}
