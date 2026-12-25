"""Run against local services with the Python Playwright package."""
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="msedge")
    page=browser.new_page()
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.goto("http://127.0.0.1:5173")
    def click(name):
        page.get_by_role("button",name=name,exact=True).click(timeout=15000)
    click("Operations")
    click("Monte Carlo")
    click("Compare plans")
    expect(page.get_by_text("completed",exact=True)).to_be_visible(timeout=15000)
    expect(page.locator("tbody:visible tr")).to_have_count(2)
    click("Performance")
    expect(page.get_by_text("Max Verstappen",exact=True)).to_be_visible(timeout=15000)
    page.get_by_label("Performance analysis").select_option("pace")
    expect(page.get_by_text("2024 walk-forward",exact=False)).to_be_visible()
    click("Knowledge base")
    page.get_by_label("Search documents").fill("safety car")
    click("Search")
    expect(page.locator("article").first).to_contain_text("FIA 2027",timeout=15000)
    click("History")
    click("Telemetry replay")
    click("Play")
    expect(page.get_by_role("button",name="Pause",exact=True)).to_be_visible()
    click("Pause")
    page.set_viewport_size({"width":390,"height":840})
    click("Operations")
    expect(page.get_by_role("button",name="Fetch data")).to_be_visible()
    assert not errors,errors
    browser.close()
    print("Local operations and replay passed")
