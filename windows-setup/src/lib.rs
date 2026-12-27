pub mod cleanup;
pub mod dialog;
pub mod files;
pub mod registration;
pub mod registry;
mod registry_cleanup;
pub mod shell;
mod user_path;

pub const PRODUCT: &str = env!("productName");
pub const VERSION: &str = env!("version");
pub const EXE: &str = concat!(env!("productName"), ".exe");
pub type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

pub fn finish(result: Result<()>, silent: bool) {
    if let Err(error) = result {
        eprintln!("{PRODUCT}: {error}");
        if !silent {
            dialog::error(&error.to_string())
        }
        std::process::exit(1)
    }
}
