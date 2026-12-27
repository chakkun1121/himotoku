fn main() {
    let path = "../src-tauri/tauri.conf.json";
    println!("cargo:rerun-if-changed={path}");
    println!("cargo:rerun-if-changed=setup.rc");
    println!("cargo:rerun-if-changed=../src-tauri/windows/sidebar.bmp");
    println!("cargo:rerun-if-changed=../src-tauri/icons/icon.ico");
    let config: serde_json::Value = serde_json::from_slice(&std::fs::read(path).unwrap()).unwrap();
    for key in ["version", "productName", "identifier"] {
        println!("cargo:rustc-env={key}={}", config[key].as_str().unwrap());
    }
    let extensions: Vec<_> = config["bundle"]["fileAssociations"]
        .as_array()
        .unwrap()
        .iter()
        .flat_map(|item| item["ext"].as_array().unwrap())
        .map(|ext| ext.as_str().unwrap())
        .collect();
    println!("cargo:rustc-env=extensions={}", extensions.join(" "));
    let mut resource = tauri_winres::WindowsResource::new();
    let version = config["version"].as_str().unwrap();
    let number = version
        .split('-')
        .next()
        .unwrap()
        .split('.')
        .fold(0u64, |n, v| (n << 16) | v.parse::<u16>().unwrap() as u64)
        << 16;
    resource.set_icon("../src-tauri/icons/icon.ico")
        .set("ProductName",config["productName"].as_str().unwrap())
        .set("CompanyName","himotoku")
        .set("ProductVersion",version).set("FileVersion",version)
        .set_version_info(tauri_winres::VersionInfo::PRODUCTVERSION,number)
        .set_version_info(tauri_winres::VersionInfo::FILEVERSION,number)
        .set_manifest(r#"<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0"><trustInfo xmlns="urn:schemas-microsoft-com:asm.v3"><security><requestedPrivileges><requestedExecutionLevel level="asInvoker" uiAccess="false"/></requestedPrivileges></security></trustInfo></assembly>"#)
        .append_rc_content(&include_str!("setup.rc").replace("SIDEBAR_PATH",&std::fs::canonicalize("../src-tauri/windows/sidebar.bmp").unwrap().to_string_lossy().trim_start_matches(r"\\?\").replace("\\","/"))).compile().unwrap();
}
