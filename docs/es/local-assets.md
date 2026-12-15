# Configuración de recursos locales

Una de las funciones características de muon es la capacidad de manejar recursos locales.
La versión de escritorio hace referencia a los recursos locales en el punto `asset://`. La versión para Android, por su parte, carga los recursos incluidos en el APK desde el punto `https://main.asset.muon.invalid/`. [Configuración de los activos en Android](./android.md#configuración-y-api-de-muon)

Si se utilizal plugin muon de Vite, no es necesario prestar mucha atención a cómo se muestran las páginas. Pero es importante saber cómo funciona la aplicación muon para manejar las páginas.
En la versión de escritorio, el lugar donde se pueden referenciar los recursos varía según el método de inicio utilizado.

1. Cuando se ejecuta `npm run dev`, muon utiliza el servidor de desarrollo de Vite para cargar la página `http://localhost:5173/index.html`.
2. Si se ejecuta la aplicación muon en `npx muon run`, entonces muon podrá referenciar directamente el contenido de `dist/` como `asset://main/`. Como resultado, `asset://main/index.html` será referenciado.
3. Si se ejecuta la aplicación muon generada en `npm run build` (como `dist-muon/linux-amd64/`, entre otras), entonces los archivos de recursos pueden ser referenciados directamente como `asset://main/`. Como resultado, se referenciará a `asset://main/index.html`. En este caso, los archivos de recursos no se referencen a `dist/`, sino a `assets.zip`, que contiene todos esos archivos en un único archivo comprimido.

El primer caso facilita la depuración con HMR de Vite. Solo al iniciar el desarrollo desde Vite se usa su servidor (`http://localhost:5173/`) como origen de la URL. Los casos 2 y 3 se asemejan a la aplicación distribuida y usan el origen `asset://main/`.

De esta manera, debemos tener cuidado cuando implementamos la aplicación muon, ya que el origen de la URL puede cambiar.
Por ejemplo, si se escribe código que determine la URL actual de forma fija, como `http://localhost:5173/`, entonces la aplicación muon comenzará a funcionar incorrectamente tan pronto como se compila.
Para los desarrolladores que utilizan Vite de forma habitual, es algo normal que, después del proceso de despliegue, el URL original cambie. Por lo tanto, no se considera que esto sea algo extraño o inusual.
