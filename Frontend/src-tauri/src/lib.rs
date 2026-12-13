/// Punto de entrada compartido por escritorio (`main.rs`) y Android.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[allow(unused_mut)]
    let mut builder = tauri::Builder::default();

    // Escritorio: una sola instancia. Si la app ya está abierta, un segundo inicio trae al frente
    // la ventana existente en lugar de abrir otro POS. Debe registrarse antes que los demás plugins.
    #[cfg(desktop)]
    {
        use tauri::Manager;

        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(ventana) = app.get_webview_window("main") {
                let _ = ventana.unminimize();
                let _ = ventana.show();
                let _ = ventana.set_focus();
            }
        }));
    }

    builder
        .setup(|app| {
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
