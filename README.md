# The 1996 Express

[Walk through the restaurant](https://llamaswithbacon.github.io/train-stop-1996/)

A fictional 1990s McDonald’s with a suspended model railway. Step through the front doors, watch the families in the booths, or order a meal and follow the action behind the counter.

![The overhead train passing above the counter](dining-room.jpg)

## Getting around

- Walk with **W A S D** or the touch joystick. Drag to look around, or use the arrow keys.
- Open **Views** with **V** for the storefront, booths, counter, and railway. Walk or drag to leave the tracking camera.
- Select the train or press **T**. Switch engines, pick a paint color, change the number of cars, stop or reverse the train, try the whistle, or turn on the rail sounds.
- Use **Order food** or **E** to go to the register. Choose quantities, place a simulated order, then open **Pick up** to collect your tray. No money changes hands.
- Press **Esc** to close a panel. The **?** button also shows the controls.

## Running locally

Use a modern browser with WebGL 2 enabled. Serve this directory with any static HTTP server, for example with Python 3.

```sh
python -m http.server 8000
```

Visit http://localhost:8000/ in the browser. The project uses native JavaScript modules and needs no build step. All runtime dependencies are local.

To run the railway tests, use Node.js 22.12 or later and run `node --test railway.test.mjs`.

## Source

- `main.js` handles movement, views, sound, and ordering.
- `railway.js` builds the track and rolling stock.
- `restaurant.js` creates the building, furnishings, and surroundings.
- `people.js` animates customers, employees, and meal service.

This is an unofficial fan project. The location and prices are fictional. McDonald’s names and marks belong to their respective owners. Three.js r170 is distributed under the [MIT license](vendor/LICENSE).
