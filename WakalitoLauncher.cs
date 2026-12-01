using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Security.Cryptography;
using System.Threading;

internal static class Launcher
{
    private static readonly string Root = Path.GetFullPath(AppDomain.CurrentDomain.BaseDirectory);
    private static readonly Dictionary<string, string> Types = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase) {
        {".html","text/html; charset=utf-8"}, {".js","text/javascript; charset=utf-8"},
        {".css","text/css; charset=utf-8"}, {".glb","model/gltf-binary"}, {".json","application/json"},
        {".wav","audio/wav"}, {".mp4","video/mp4"}, {".webm","video/webm"}, {".ogg","audio/ogg"},
        {".png","image/png"}, {".jpg","image/jpeg"}, {".jpeg","image/jpeg"}, {".svg","image/svg+xml"},
        {".webp","image/webp"}, {".woff2","font/woff2"}, {".wasm","application/wasm"}
    };

    public static int Main(string[] args)
    {
        Console.Title = "WAKALITO SOUND";
        Console.OutputEncoding = Encoding.UTF8;
        if (!File.Exists(Path.Combine(Root, "index.html"))) {
            Console.WriteLine("Coloca este ejecutable junto a index.html, en la carpeta completa de Wakalito.");
            if (!Console.IsInputRedirected) Console.ReadLine();
            return 1;
        }
        bool openBrowser = Array.IndexOf(args, "--no-browser") < 0;
        string instance;
        using (var hash = SHA256.Create())
            instance = Convert.ToBase64String(hash.ComputeHash(Encoding.UTF8.GetBytes(Root.ToUpperInvariant())));
        TcpListener listener = null;
        string url = null;
        for (int port = 8765; port < 8785; port++) {
            url = "http://127.0.0.1:" + port + "/";
            listener = new TcpListener(IPAddress.Loopback, port);
            try {
                listener.Start();
                break;
            } catch (SocketException) {
                listener.Stop();
                listener = null;
                if (IsRunningHere(url, instance)) {
                    if (openBrowser) Open(url);
                    return 0;
                }
            }
        }
        if (listener == null) {
            Console.WriteLine("No hay puertos locales libres entre 8765 y 8784.");
            if (!Console.IsInputRedirected) Console.ReadLine();
            return 1;
        }
        Console.WriteLine("WAKALITO SOUND  " + url);
        Console.WriteLine("Mantén esta ventana abierta mientras uses la aplicación. Ctrl+C para detenerla.");
        if (openBrowser) Open(url);
        while (true) {
            TcpClient client = listener.AcceptTcpClient();
            ThreadPool.QueueUserWorkItem(_ => Serve(client, instance));
        }
    }

    private static void Open(string url)
    {
        try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); }
        catch (Exception) { Console.WriteLine("Abre esta dirección en tu navegador: " + url); }
    }

    private static bool IsRunningHere(string url, string instance)
    {
        try {
            var request = (HttpWebRequest)WebRequest.Create(url + "__wakalito_instance");
            request.Proxy = null;
            request.Timeout = 500;
            request.ReadWriteTimeout = 500;
            using (var response = (HttpWebResponse)request.GetResponse())
                return response.Headers["X-Wakalito-Instance"] == instance;
        } catch (WebException) { return false; }
    }

    private static void Serve(TcpClient client, string instance)
    {
        using (client) {
            try {
                client.ReceiveTimeout = 5000;
                client.SendTimeout = 12000;
                var stream = client.GetStream();
                var request = ReadHeaders(stream);
                if (request == null) return;
                var lines = request.Split(new[] {"\r\n"}, StringSplitOptions.None);
                var host = Array.Find(lines, line => line.StartsWith("Host:", StringComparison.OrdinalIgnoreCase));
                var address = (IPEndPoint)client.Client.LocalEndPoint;
                if (host == null || host.Substring(5).Trim() != "127.0.0.1:" + address.Port) {
                    Reply(stream, "400 Bad Request", "text/plain", 0, "");
                    return;
                }
                var parts = lines[0].Split(' ');
                if (parts.Length != 3) return;
                bool head = parts[0] == "HEAD";
                if (!head && parts[0] != "GET") {
                    Reply(stream, "405 Method Not Allowed", "text/plain", 0, "Allow: GET, HEAD\r\n");
                    return;
                }
                string path = parts[1].Split('?')[0];
                if (path == "/__wakalito_instance") {
                    Reply(stream, "204 No Content", "text/plain", 0, "X-Wakalito-Instance: " + instance + "\r\n");
                    return;
                }
                string relative = path == "/" ? "index.html" : Uri.UnescapeDataString(path.TrimStart('/'));
                if (relative.IndexOfAny(new[] {'\\', ':', '\0'}) >= 0 || Array.Exists(relative.Split('/'), segment => segment == ".." || segment == ".")) {
                    Reply(stream, "404 Not Found", "text/plain", 0, "");
                    return;
                }
                string file = Path.GetFullPath(Path.Combine(Root, relative));
                string type;
                if (!file.StartsWith(Root, StringComparison.OrdinalIgnoreCase) ||
                    !Types.TryGetValue(Path.GetExtension(file), out type) || !File.Exists(file)) {
                    Reply(stream, "404 Not Found", "text/plain", 0, "");
                    return;
                }
                string range = Array.Find(lines, line => line.StartsWith("Range:", StringComparison.OrdinalIgnoreCase));
                using (var content = File.OpenRead(file)) {
                    long start = 0, end = content.Length - 1;
                    string extra = "Accept-Ranges: bytes\r\n";
                    if (range != null && !ReadRange(range.Substring(6).Trim(), content.Length, out start, out end)) {
                        Reply(stream, "416 Range Not Satisfiable", type, 0, extra + "Content-Range: bytes */" + content.Length + "\r\n");
                        return;
                    }
                    long count = end - start + 1;
                    if (range != null) extra += "Content-Range: bytes " + start + "-" + end + "/" + content.Length + "\r\n";
                    Reply(stream, range == null ? "200 OK" : "206 Partial Content", type, count, extra);
                    if (head) return;
                    content.Position = start;
                    byte[] buffer = new byte[65536];
                    while (count > 0) {
                        int read = content.Read(buffer, 0, (int)Math.Min(count, buffer.Length));
                        if (read == 0) break;
                        stream.Write(buffer, 0, read);
                        count -= read;
                    }
                }
            } catch (IOException) {} catch (SocketException) {} catch (ArgumentException) {} catch (UnauthorizedAccessException) {}
        }
    }

    private static string ReadHeaders(Stream stream)
    {
        using (var buffer = new MemoryStream()) {
            int ending = 0;
            for (int i = 0; i < 16384; i++) {
                int value = stream.ReadByte();
                if (value < 0) return null;
                buffer.WriteByte((byte)value);
                ending = (ending << 8) | value;
                if (ending == 0x0d0a0d0a) return Encoding.ASCII.GetString(buffer.ToArray());
            }
            return null;
        }
    }

    private static bool ReadRange(string value, long length, out long start, out long end)
    {
        start = 0;
        end = length - 1;
        if (!value.StartsWith("bytes=", StringComparison.OrdinalIgnoreCase) || length == 0) return false;
        var pieces = value.Substring(6).Split('-');
        if (pieces.Length != 2) return false;
        long number;
        if (pieces[0] == "") {
            if (!long.TryParse(pieces[1], NumberStyles.None, CultureInfo.InvariantCulture, out number) || number == 0) return false;
            start = Math.Max(0, length - number);
            return true;
        }
        if (!long.TryParse(pieces[0], NumberStyles.None, CultureInfo.InvariantCulture, out start) || start >= length) return false;
        if (pieces[1] == "") return true;
        if (!long.TryParse(pieces[1], NumberStyles.None, CultureInfo.InvariantCulture, out number) || number < start) return false;
        end = Math.Min(end, number);
        return true;
    }

    private static void Reply(Stream stream, string status, string type, long count, string extra)
    {
        byte[] response = Encoding.ASCII.GetBytes("HTTP/1.1 " + status + "\r\nContent-Type: " + type +
            "\r\nContent-Length: " + count + "\r\nConnection: close\r\nCache-Control: no-cache\r\n" + extra + "\r\n");
        stream.Write(response, 0, response.Length);
    }
}
