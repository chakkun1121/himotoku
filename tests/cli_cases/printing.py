def check_printing(run, root, source):
    pdf = root / "print.pdf"
    run("--edit", pdf, source, "--paper", "A4P", "--rows", "2", "--height-mm", "220", "--overlap-mm", "5")
    assert pdf.read_bytes().startswith(b"%PDF-1.4") and b"/Count 3 " in pdf.read_bytes()
    for memo in ["dots", "blank"]:
        target = root / (memo + ".pdf")
        run(
            "--edit",
            target,
            source,
            "--worksheet",
            memo,
            "--paper",
            "B5",
            "--color",
            "mono",
            "--opacity",
            "70",
            "--contrast",
            "120",
        )
        data = target.read_bytes()
        assert b"/Count 1 " in data and (b"0.706 G" in data) == (memo == "dots")
        assert b"283.46457 0 116.22047 cm" in data  # 100 mm tall, 41 mm above lower edge
    run("--edit", root / "custom.pdf", source, "--worksheet", "blank", "--paper", "250x180", "--color", "color")
    run("--edit", root / "portrait.pdf", source, "--worksheet", "dots", "--paper", "A4P", "--height-mm", "80")
    assert b"226.77165 0 307.55906 cm" in (root / "portrait.pdf").read_bytes()
    grid = root / "grid.pdf"
    run("--print-grid", grid, "--paper", "A4P")
    grid_data = grid.read_bytes()
    assert grid_data.count(b" l S") == 130  # 50 grid lines and 4 x 20 ticks
    assert grid_data.count(b"(20) Tj") == 4
    assert b"283.46457 283.46457 re S" in grid_data
    assert b"592.44094 839.05512 re S" in grid_data
    assert b"841.88976 l S" in grid_data and b"595.27559 " in grid_data
    run("--print-grid", root / "tiny.pdf", "--paper", "90x120", success=False)
    run("--edit", root / "corrected.pdf", source, "--worksheet", "blank", "--measured-mm", "98")
    assert b"289.24956 0 " in (root / "corrected.pdf").read_bytes()
    for option in [
        ("--worksheet", "invalid"),
        ("--worksheet", "dots", "--rows", "2"),
        ("--worksheet", "dots", "--paper", "210x90"),
        ("--opacity", "50"),
    ]:
        run("--edit", root / "bad.pdf", source, *option, success=False)
